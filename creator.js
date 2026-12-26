// Studio "Complex" mode: scripts, lighting, lights and particles, animations.
(() => {
  const SLOTS = ['idle', 'walk', 'jump', 'fall', 'climb', 'swim', 'emote1', 'emote2', 'emote3'], LIMBS = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
  const fxOf = o => Object.assign(o.fx || (o.fx = {}), { scripts:o.fx.scripts || [], light:o.fx.light || {}, parts:o.fx.parts || {}, anims:o.fx.anims || {}, slots:o.fx.slots || {} });
  const hex = (v, d) => /^#[0-9a-f]{6}$/i.test(v) ? v : d, num = (v, d, a, b) => Number.isFinite(+v) && v !== '' && v != null ? Math.max(a, Math.min(b, +v)) : d;

  // ---- runtime ----
  let live = null, frame = null, emitters = [];
  const meshAt = p => worldGroup.children.find(o => Math.abs(o.position.x - p.p[0]) + Math.abs(o.position.y - p.p[1]) + Math.abs(o.position.z - p.p[2]) < .01);
  const colOf = m => colliders.find(c => c.mesh === m);
  function emitter(mesh, kind) {
    const [color, size, vy, spread] = { fire:[0xff7b1a, .7, 5, 1], smoke:[0x999999, 1.4, 3, 1.5], sparkles:[0xfff3a0, .35, 1, 3], rain:[0x66aaff, .25, -18, 8] }[kind] || [];
    if (color === undefined) return;
    const n = 120, pos = new Float32Array(n * 3), age = [...Array(n)].map(Math.random), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent:true, opacity:.8, depthWrite:false })); pts.frustumCulled = false; pts.raycast = () => {}; worldGroup.add(pts);
    emitters.push(dt => { age.forEach((a, i) => { age[i] = (a + dt * .6) % 1; if (age[i] < a || !pos[i * 3 + 1]) pos.set([mesh.position.x + (Math.random() - .5) * spread, 0, mesh.position.z + (Math.random() - .5) * spread], i * 3); pos[i * 3 + 1] = mesh.position.y + (kind === 'rain' ? 16 : .5) + vy * age[i]; }); g.attributes.position.needsUpdate = true; });
  }
  function applyLight(l) {
    if (l.sky) scene.background = new THREE.Color(hex(l.sky, '#87ceeb'));
    if (l.fog) scene.fog.color.set(hex(l.fog, '#cfe9ff'));
    if (l.sun) dirLight.color.set(hex(l.sun, '#ffffff'));
    if (l.brightness !== undefined) dirLight.intensity = num(l.brightness, .9, 0, 3);
    if (l.ambient) hemi.groundColor.set(hex(l.ambient, '#334155'));
  }
  // Creator code runs in a sealed iframe + worker: no access to the site, accounts or network.
  const WORKER = `const touch={},tick=[],mods={},send=m=>postMessage(m);
const game={part:n=>({set:p=>send({op:'set',n,p}),onTouch:f=>{(touch[n]=touch[n]||[]).push(f);send({op:'watch',n})}}),toast:t=>send({op:'toast',t:String(t)}),lighting:p=>send({op:'light',p}),onTick:f=>tick.push(f),wait:s=>new Promise(r=>setTimeout(r,s*1000))};
const require=n=>{const m=mods[n];if(!m)throw Error('No ModuleScript named '+n);if(!m.done){m.done=1;m.run(m.module,m.module.exports)}return m.module.exports};
const F=Object.getPrototypeOf(async()=>{}).constructor,fail=e=>send({op:'toast',t:'Script error: '+e.message});
onmessage=({data:d})=>{if(d.touch){(touch[d.touch]||[]).forEach(f=>{try{f()}catch(e){fail(e)}});return}
for(const s of d.scripts)if(s.type==='ModuleScript'){try{const run=Function('game','require','module','exports',s.code);mods[s.name]={module:{exports:{}},run:(m,x)=>run(game,require,m,x)}}catch(e){fail(e)}}
for(const s of d.scripts)if(s.type!=='ModuleScript'){try{new F('game','require',s.code)(game,require).catch(fail)}catch(e){fail(e)}}
setInterval(()=>tick.forEach(f=>{try{f(.1)}catch(e){fail(e)}}),100)}`;
  function stop() { if (frame) frame.remove(); frame = null; live = null; emitters = []; }
  function run(parts, fx) {
    live = { parts, watch:new Set() };
    applyLight(fx.light);
    parts.forEach(p => { const o = fx.parts[p.id], m = o && meshAt(p); if (!m) return; if (o.light) { const l = new THREE.PointLight(new THREE.Color(hex(o.light, '#ffffff')), 1.5, 30); l.position.copy(m.position); l.position.y += p.s[1]; worldGroup.add(l); } emitter(m, o.particles); });
    if (!fx.scripts.length) return;
    const boot = `<meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline' 'unsafe-eval' blob:;worker-src blob:"><script>const w=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER).replace(/</g, '\\u003c')}])));w.onmessage=e=>parent.postMessage(e.data,'*');onmessage=e=>w.postMessage(e.data)<\/script>`;
    frame = document.createElement('iframe'); frame.sandbox = 'allow-scripts'; frame.style.display = 'none';
    frame.onload = () => frame.contentWindow.postMessage({ scripts:fx.scripts.slice(0, 40) }, '*'); frame.srcdoc = boot; document.body.append(frame);
  }
  addEventListener('message', e => {
    if (!frame || e.source !== frame.contentWindow || !e.data) return;
    const d = e.data;
    if (d.op === 'toast') toast(esc(String(d.t).slice(0, 120)));
    if (d.op === 'light' && d.p) applyLight(d.p);
    if (d.op === 'watch') live.watch.add(String(d.n));
    if (d.op === 'set' && d.p) live.parts.filter(p => p.name === d.n).forEach(p => {
      const m = p.mesh || (p.mesh = meshAt(p)); if (!m) return; const c = colOf(m), v = d.p;
      if (Array.isArray(v.position) && v.position.length === 3) { m.position.set(...v.position.map(n => num(n, 0, -5000, 5000))); if (c) Object.assign(c, { x:m.position.x, y:m.position.y, z:m.position.z }); }
      if (v.color) [].concat(m.material).forEach(x => x.color && x.color.set(hex(v.color, '#ffffff')));
      if (v.visible !== undefined) m.visible = !!v.visible;
      if (v.collide !== undefined && c) c.dead = !v.collide;
    });
  });
  let touching = '';
  setInterval(() => {
    if (!state.activeGame) { if (live) stop(); return; }
    if (!live || !frame) return;
    const s = player.standing, p = s && live.parts.find(q => q.mesh === s.mesh || meshAt(q) === s.mesh), n = p && live.watch.has(p.name) ? p.name : '';
    if (n && n !== touching) frame.contentWindow.postMessage({ touch:n }, '*'); touching = n;
  }, 100);
  const base = buildWorld;
  buildWorld = mode => { stop(); base(mode); const g = GAMES.find(x => x.id === mode); if (g && g.studio && g.data && g.data.fx) run(g.data.parts || [], fxOf({ fx:JSON.parse(JSON.stringify(g.data.fx)) })); };
  const baseObj = stGameObj;
  stGameObj = (id, title) => { const g = baseObj(id, title); g.data = Object.assign({}, g.data, { fx:fxOf(ST.project) }); return g; };

  // ---- animations (also plays emotes on keys 1-3) ----
  let emote = null, last = performance.now();
  const seen = new WeakMap();
  function pose(root, anims, forced, air) {
    const parts = root.userData.parts; if (!parts) return;
    const prev = seen.get(root) || { p:root.position.clone(), used:false }, d = root.position.clone().sub(prev.p); prev.p.copy(root.position); seen.set(root, prev);
    const name = forced || air || (Math.abs(d.y) > .08 ? (d.y > 0 ? 'jump' : 'fall') : Math.hypot(d.x, d.z) > .03 ? 'walk' : 'idle'), a = anims[name];
    if (!a || !a.frames.length) { if (prev.used) LIMBS.forEach(l => parts[l] && parts[l].rotation.set(0, 0, 0)); prev.used = false; return; }
    prev.used = true;
    const t = (performance.now() / 1000) % a.length, j = a.frames.findIndex(f => f.t > t), B = a.frames[j < 0 ? a.frames.length - 1 : j], A = a.frames[Math.max(0, (j < 0 ? a.frames.length : j) - 1)], k = B.t > A.t ? Math.max(0, Math.min(1, (t - A.t) / (B.t - A.t))) : 0;
    LIMBS.forEach(l => { if (parts[l] && (A[l] || B[l])) { const x = A[l] || B[l], y = B[l] || A[l]; parts[l].rotation.set(...[0, 1, 2].map(i => (x[i] + (y[i] - x[i]) * k) * Math.PI / 180)); } });
  }
  const draw = renderer.render.bind(renderer);
  renderer.render = (s, c) => {
    if (s === scene) {
      const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now; emitters.forEach(f => f(dt));
      const g = GAMES.find(x => x.id === state.activeGame), fx = g && g.data && g.data.fx;
      if (fx) {
        const set = {}; SLOTS.forEach(n => { const a = fx.anims && fx.anims[fx.slots && fx.slots[n]]; if (a) set[n] = a; });
        pose(localAvatar, set, emote, player.swim ? 'swim' : null);
        remotePlayers.forEach(rp => { if (rp.game === state.activeGame) pose(rp.root, set, SLOTS.includes(rp.emote) ? rp.emote : null); });
      }
    }
    draw(s, c);
  };
  addEventListener('keydown', e => { if (!state.activeGame || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return; if (/^Digit[123]$/.test(e.code)) { emote = 'emote' + e.code[5]; clearTimeout(pose.t); pose.t = setTimeout(() => emote = null, 4000); } });
  const basePay = myPayload; myPayload = () => Object.assign(basePay(), emote ? { em:emote } : {});
  const basePeer = handlePeerData; handlePeerData = (id, d) => { basePeer(id, d); const r = d && d.type === 'state' && remotePlayers.get(id); if (r) r.emote = d.em; };
  function readAnim(file, done) {
    if (file.size > 40000) return stMsg('Animation file is too big (40 KB max).');
    file.text().then(t => {
      try {
        const j = JSON.parse(t), frames = j.frames.slice(0, 200).map(f => { const o = { t:num(f.t, 0, 0, 30) }; LIMBS.forEach(l => { if (Array.isArray(f[l])) o[l] = [0, 1, 2].map(i => num(f[l][i], 0, -360, 360)); }); return o; }).sort((a, b) => a.t - b.t);
        done(file.name.replace(/\.json$/i, '').toLowerCase().slice(0, 24), { length:num(j.length, 1, .1, 30), frames });
      } catch (_) { stMsg('That is not a valid animation .json file.'); }
    });
  }

  // ---- Complex mode window ----
  const el = (tag, props, kids) => { const e = Object.assign(document.createElement(tag), props || {}); (kids || []).forEach(k => e.append(k)); return e; };
  const win = el('div'); win.style.cssText = 'display:none;position:fixed;z-index:9500;background:#232527;color:#eee;border-radius:12px;box-shadow:0 10px 40px #000a;font:13px system-ui;grid-template-rows:40% 60%;overflow:hidden';
  // docked to the right on wide screens, along the bottom on narrow ones
  win.style.cssText += innerWidth > 700 ? ';right:8px;top:60px;bottom:60px;width:320px' : ';left:4px;right:4px;bottom:56px;height:45vh';
  const tree = el('div'), view = el('div'); tree.style.cssText = 'overflow:auto;padding:8px;border-bottom:1px solid #444'; view.style.cssText = 'overflow:auto;padding:12px'; win.append(tree, view);
  const toggle = el('button', { textContent:'Mode: Simple' }); toggle.style.cssText = 'display:none;position:fixed;right:10px;bottom:10px;z-index:9600;padding:8px 12px;border:0;border-radius:8px;background:#335fff;color:#fff;font-weight:700';
  document.body.append(win, toggle);
  let open = false, sel = { kind:'light' };
  toggle.onclick = () => { open = !open; if (open) draw2(); else stRebuildAll(); };
  setInterval(() => { const shown = ST.open && !$('studio').classList.contains('hidden'); toggle.style.display = shown ? '' : 'none'; win.style.display = shown && open ? 'grid' : 'none'; toggle.textContent = open ? 'Mode: Complex' : 'Mode: Simple'; }, 200);
  const dirty = () => { ST.dirty = true; };
  const redraw = () => { dirty(); stRebuildAll(); };   // show part edits in the 3D view right away
  const field = (label, value, set, type) => { const i = el('input', { type:type || 'text', value:value == null ? '' : value }); i.style.cssText = 'margin:3px 8px'; if (type === 'checkbox') i.checked = !!value; i.onchange = () => { set(type === 'checkbox' ? i.checked : i.value); dirty(); }; return el('label', {}, [el('div', {}, [label, i])]); };
  const item = (text, on, depth) => { const b = el('div', { textContent:text, onclick:on }); b.style.cssText = 'cursor:pointer;padding:3px;padding-left:' + (4 + (depth || 0) * 12) + 'px'; return b; };
  const dropZone = (e, fn) => { e.ondragover = ev => ev.preventDefault(); e.ondrop = ev => { ev.preventDefault(); fn(ev.dataTransfer); }; return e; };
  function draw2() {
    const P = ST.project, fx = fxOf(P), go = s => () => { sel = s; draw2(); };
    const importAnim = (files, slot) => [...files].forEach(f => readAnim(f, (name, a) => { fx.anims[name] = a; const s = slot || (SLOTS.includes(name) && name); if (s) fx.slots[s] = name; dirty(); draw2(); }));
    const add = type => () => { const s = { type, name:type + (fx.scripts.length + 1), code:type === 'ModuleScript' ? 'module.exports = {};' : "game.toast('Hello!');" }; fx.scripts.push(s); sel = { kind:'script', s }; dirty(); draw2(); };
    tree.replaceChildren(el('b', { textContent:'Explorer' }), item('💡 Lighting', go({ kind:'light' })), item('🧱 Workspace (' + P.parts.length + ')', null),
      ...P.parts.slice(0, 400).map(p => item(p.name, go({ kind:'part', p }), 1)),
      item('📜 Scripts', null), ...fx.scripts.map(s => item(({ Script:'⬜ ', LocalScript:'🟦 ', ModuleScript:'🟪 ' })[s.type] + s.name, go({ kind:'script', s }), 1)),
      ...['Script', 'LocalScript', 'ModuleScript'].map(t => item('+ ' + t, add(t), 1)),
      dropZone(item('🎞 Animations (drop .json here)', null), d => importAnim(d.files)),
      ...Object.keys(fx.anims).map(n => { const i = item(n, null, 1); i.draggable = true; i.ondragstart = ev => ev.dataTransfer.setData('text', n); return i; }),
      item('🕺 AnimHandler', go({ kind:'anim' })));
    view.replaceChildren();
    if (sel.kind === 'light') view.append(el('h3', { textContent:'Lighting' }), ...[['Sky', 'sky'], ['Fog', 'fog'], ['Sun', 'sun'], ['Ambient', 'ambient']].map(([l, k]) => field(l, fx.light[k] || '#ffffff', v => fx.light[k] = v, 'color')), field('Sun brightness (0-3)', fx.light.brightness, v => fx.light.brightness = v, 'number'));
    if (sel.kind === 'part') {
      const p = sel.p, o = fx.parts[p.id] || (fx.parts[p.id] = {}), pick = el('select', {}, ['none', 'fire', 'smoke', 'sparkles', 'rain'].map(n => el('option', { textContent:n })));
      pick.value = o.particles || 'none'; pick.onchange = () => { o.particles = pick.value; dirty(); };
      view.append(el('h3', { textContent:'Properties' }), field('Name', p.name, v => { p.name = v.slice(0, 24); draw2(); }), field('Color', p.color, v => { p.color = v; redraw(); }, 'color'), field('Transparency (0-0.95)', p.transp, v => { p.transp = num(v, 0, 0, .95); redraw(); }, 'number'), field('CanCollide', p.collide, v => p.collide = v, 'checkbox'),
        ...[['Position', 'p'], ['Size', 's'], ['Rotation', 'r']].flatMap(([l, k]) => ['X', 'Y', 'Z'].map((a, i) => field(l + ' ' + a, p[k][i], v => { p[k][i] = k === 's' ? num(v, 1, .1, 1024) : num(v, 0, -5000, 5000); redraw(); }, 'number'))),
        el('div', {}, ['ParticleEmitter ', pick]), field('PointLight color', o.light || '#000000', v => o.light = v === '#000000' ? '' : v, 'color'));
    }
    if (sel.kind === 'script') {
      const s = sel.s, code = el('textarea', { value:s.code, spellcheck:false }); code.style.cssText = 'width:96%;height:26vh;background:#111;color:#d6f5d6;font:13px monospace'; code.oninput = () => { s.code = code.value.slice(0, 8000); dirty(); };
      view.append(field(s.type + ' name', s.name, v => { s.name = v.slice(0, 24); draw2(); }), code, el('pre', { textContent:"JavaScript. Examples:\ngame.part('Door').onTouch(async () => { game.part('Door').set({ collide:false, visible:false }); });\ngame.lighting({ sky:'#000022', brightness:0.3 });\nawait game.wait(2); game.toast('Go!');\nconst m = require('ModuleScript1');" }), el('button', { textContent:'Delete script', onclick:() => { fx.scripts.splice(fx.scripts.indexOf(s), 1); sel = { kind:'light' }; dirty(); draw2(); } }));
    }
    if (sel.kind === 'anim') view.append(el('h3', { textContent:'AnimHandler' }), el('p', { textContent:'Drag an animation here from the Explorer or your computer.' }), ...SLOTS.map(n => {
      const z = el('div', { textContent:n + ': ' + (fx.slots[n] || 'default'), onclick:() => { delete fx.slots[n]; dirty(); draw2(); } }); z.style.cssText = 'border:1px dashed #777;border-radius:8px;padding:8px;margin:4px';
      return dropZone(z, d => { if (d.files.length) return importAnim(d.files, n); const a = d.getData('text'); if (fx.anims[a]) { fx.slots[n] = a; dirty(); draw2(); } });
    }), el('pre', { textContent:'File format (degrees):\n{"length":1,"frames":[{"t":0,"leftArm":[0,0,0]},{"t":0.5,"leftArm":[90,0,0]}]}\nLimbs: ' + LIMBS.join(', ') }));
  }
})();
