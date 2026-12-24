// Visual upgrade for the official games. Scenery only: nothing here collides or can be shot.
(() => {
  const L = {   // sky top, middle, horizon, sun/light colour, ground bounce, fog, kind of scenery
    obby:['#1554d1','#4ea8ff','#d8f3ff','#fff2cc',0x5a7bb0,0xd8f3ff,'islands'], speedrun:['#0b6fb8','#48d6d0','#ffe9a8','#ffe0a0',0x4f8f80,0xffe9a8,'islands'],
    tower:['#120b3d','#6d3b8f','#ffab7a','#ffc08a',0x40305f,0xc9788a,'islands'], tycoon:['#1479d6','#69c7ff','#eafbe0','#fff4d6',0x3f7a44,0xdff3e4,'hills'],
    classic:['#2668c4','#75b9f5','#e3f3ff','#fff6e0',0x4a7a55,0xd9eefc,'hills'], town:['#3b6fc4','#f3a96b','#ffe1b8','#ffd29a',0x55704a,0xf0d3b8,'hills'],
    coins:['#2b7fd9','#8fd3ff','#fff3c4','#ffe9a0',0x6a8a3c,0xf3eecb,'hills'], flood:['#14467f','#4f95c9','#cfe9f2','#e8f4ff',0x2b5a7a,0xbcdbe8,'islands'],
    survival:['#0d0205','#5a0f0a','#ff6a1a','#ff8a4a',0x5a1505,0x5a1a0c,'lava'], laser:['#02010d','#1b0a45','#7a1fa2','#b58cff',0x180a40,0x1a0b3d,'neon'],
    disco:['#05010f','#2a0b4a','#0e7490','#ffd6ff',0x2a1050,0x1c0b35,'neon']
  };
  const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
  const lam = (color, glow) => new THREE.MeshLambertMaterial({ color, emissive:glow || 0, flatShading:true });
  const G = { box:new THREE.BoxGeometry(1, 1, 1), cone:new THREE.ConeGeometry(1, 1, 7), rock:new THREE.DodecahedronGeometry(1), ball:new THREE.IcosahedronGeometry(1, 1), ring:new THREE.TorusGeometry(1, .04, 8, 48) };
  const add = (parent, geo, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.raycast = () => {}; parent.add(m); return m; };
  const animate = (mesh, fn) => { mesh.frustumCulled = false; mesh.onBeforeRender = () => fn(performance.now() / 1000); };

  function sky(t, night) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, t[0]); gr.addColorStop(.55, t[1]); gr.addColorStop(1, t[2]); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
    if (night) for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(255,255,255,' + R(.2, .9) + ')'; g.fillRect(R(0, 1024), R(0, 330), R(1, 2.2), R(1, 2.2)); }
    const s = g.createRadialGradient(780, 110, 6, 780, 110, 170); s.addColorStop(0, t[3]); s.addColorStop(.18, t[3] + 'cc'); s.addColorStop(1, t[3] + '00'); g.fillStyle = s; g.fillRect(560, 0, 450, 300);
    scene.background = new THREE.CanvasTexture(c);
  }
  function tree(p, x, y, z, s) {
    add(p, G.box, lam(0x7a4a24), x, y + s, z, s * .4, s * 2, s * .4);
    const leaf = lam(pick([0x2f9e44, 0x40b554, 0x23803a]));
    [0, 1, 2].forEach(i => add(p, G.cone, leaf, x, y + s * (2.4 + i * .9), z, s * (1.5 - i * .35), s * 1.6, s * (1.5 - i * .35)));
  }
  function motes(color, size, rise, area, cx, cz) {
    const n = 450, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([cx + R(-area, area), R(-5, 55), cz + R(-area, area)], i * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, transparent:true, opacity:.8, depthWrite:false }));
    pts.raycast = () => {}; worldGroup.add(pts);
    animate(pts, t => { pts.position.y = rise ? (t * rise) % 8 : Math.sin(t * .6) * 1.5; });
  }
  function dress(mode) {
    const t = L[mode]; if (!t) return;
    let x0 = -20, x1 = 20, z0 = -20, z1 = 20;
    colliders.forEach(c => { if (c.w > 200) return; x0 = Math.min(x0, c.x - c.w / 2); x1 = Math.max(x1, c.x + c.w / 2); z0 = Math.min(z0, c.z - c.d / 2); z1 = Math.max(z1, c.z + c.d / 2); });
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2, kind = t[6], night = kind === 'neon' || kind === 'lava';
    sky(t, night); scene.fog.color.setHex(t[5]); dirLight.color.set(t[3]); dirLight.intensity = night ? .7 : 1.05; hemi.groundColor.setHex(t[4]);
    const deco = new THREE.Group(); worldGroup.add(deco);
    // a point outside the play area, so scenery never blocks the course
    const around = (gap, spread) => { const a = R(0, Math.PI * 2), k = gap + R(0, spread); return [cx + Math.cos(a) * (rx * 1.42 + k), cz + Math.sin(a) * (rz * 1.42 + k)]; };

    if (kind === 'islands') {
      for (let i = 0; i < 16; i++) {
        const [x, z] = around(16, 70), y = R(-14, 26), s = R(3, 9);
        add(deco, G.box, lam(0x57b84a), x, y, z, s * 2, 1.2, s * 2);
        add(deco, G.cone, lam(0x8a6a4f), x, y - s - .6, z, s * 1.35, s * 2, s * 1.35).rotation.x = Math.PI;
        tree(deco, x + R(-s, s) * .5, y + .6, z + R(-s, s) * .5, R(.8, 1.7));
      }
      motes(0xffffff, .35, 0, Math.max(rx, rz) + 30, cx, cz);
    } else if (kind === 'hills') {
      add(deco, G.box, lam(mode === 'town' ? 0x5d8f45 : 0x62a84a), cx, -3.2, cz, 700, 2, 700);
      for (let i = 0; i < 34; i++) { const [x, z] = around(75, 90), h = R(18, 55); add(deco, G.cone, lam(pick([0x5b8c6a, 0x6d9c78, 0x4d7a63])), x, h / 2 - 3, z, h * .9, h, h * .9); if (h > 40) add(deco, G.cone, lam(0xf4f8ff), x, h - 3 - h * .11, z, h * .2, h * .23, h * .2); }
      for (let i = 0; i < 70; i++) { const [x, z] = around(8, 55); tree(deco, x, -2.2, z, R(1, 2.2)); }
      for (let i = 0; i < 160; i++) { const [x, z] = around(3, 45); add(deco, G.ball, lam(pick([0xff5d8f, 0xffd43b, 0xffffff, 0xb197fc])), x, -1.9, z, .35, .35, .35); }
      motes(0xfff3a0, .3, 0, Math.max(rx, rz) + 20, cx, cz);
    } else if (kind === 'lava') {
      const lava = add(deco, G.box, new THREE.MeshBasicMaterial({ color:0xff5200 }), cx, -9, cz, 700, 1, 700);
      animate(lava, s => lava.material.color.setHSL(.05 + Math.sin(s * 1.3) * .015, 1, .5));
      for (let i = 0; i < 46; i++) { const [x, z] = around(10, 80), h = R(8, 34); add(deco, G.cone, lam(0x241414, 0x1a0500), x, h / 2 - 10, z, R(5, 12), h, R(5, 12)); }
      motes(0xffa230, .45, 3, 60, cx, cz);
    } else {
      const C = [0x22d3ee, 0xf472b6, 0xa78bfa, 0x4ade80];
      for (let i = 0; i < 28; i++) { const [x, z] = around(12, 30), h = R(8, 36), col = C[i % 4]; add(deco, G.box, lam(0x140a2e), x, h / 2 - 8, z, 4, h, 4); add(deco, G.box, new THREE.MeshBasicMaterial({ color:col }), x, h - 8, z, 4.4, .5, 4.4); }
      for (let i = 0; i < 4; i++) { const r = add(deco, G.ring, new THREE.MeshBasicMaterial({ color:C[i] }), cx, 26 + i * 5, cz, 34 - i * 5, 34 - i * 5, 34 - i * 5); animate(r, s => r.rotation.set(Math.PI / 2 + Math.sin(s * .4 + i) * .25, 0, s * .2)); }
      if (mode === 'disco') { const ball = add(deco, G.ball, new THREE.MeshPhongMaterial({ color:0xdddddd, emissive:0x333344, shininess:120, flatShading:true }), 0, 20, 0, 4, 4, 4); animate(ball, s => ball.rotation.y = s); }
      motes(0xc4b5fd, .4, 1, 60, cx, cz);
    }
  }
  const base = buildWorld;
  buildWorld = mode => { dirLight.color.set(0xffffff); dirLight.intensity = .9; hemi.groundColor.setHex(0x334155); base(mode); dress(mode); };
})();
