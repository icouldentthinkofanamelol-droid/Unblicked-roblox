// Level structures and the 12-plot tycoon. Loads before looks.js so scenery fits around the new layouts.
(() => {
  const S = (x, y, z, w, h, d, c, mat, type, glow) => addSolid(x, y, z, w, h, d, c, type || 'solid', glow || 0, mat || 'plastic');
  const pillar = (x, y, z, h, c) => { S(x, y + h / 2, z, 2, h, 2, c, 'brick'); S(x, y + h + .5, z, 3, 1, 3, 0xf1f5f9, 'concrete'); };
  const arch = (x, y, z, w, h, c) => { pillar(x - w / 2, y, z, h, c); pillar(x + w / 2, y, z, h, c); S(x, y + h + 2, z, w + 3, 2, 2.5, c, 'brick'); };
  const stairs = (x, z, rise, c, dir) => { for (let i = 0; i < rise; i++) S(x, (i + 1) / 2, z + dir * i * 1.6, 5, i + 1, 1.6, c, 'concrete'); };
  const tower = (x, z, h, c) => { S(x, h / 2, z, 7, h, 7, c, 'brick'); S(x, h + .5, z, 9, 1, 9, 0x64748b, 'concrete'); [[-4,-4],[4,-4],[-4,4],[4,4]].forEach(o => S(x + o[0], h + 2, z + o[1], 1, 2, 1, 0x64748b, 'concrete')); };
  const clear = () => { worldGroup.children.slice().forEach(o => { if (o !== waterMesh && !clouds.includes(o)) worldGroup.remove(o); }); colliders = []; pickups = []; };

  // ---- tycoon: 6 plots on each side of a street ----
  const COL = [0xef4444,0xf97316,0xeab308,0x84cc16,0x22c55e,0x14b8a6,0x06b6d4,0x3b82f6,0x6366f1,0xa855f7,0xec4899,0x94a3b8];
  let plots = [], mine = null;
  const at = i => ({ x:(i % 6 - 2.5) * 38, z:i < 6 ? -34 : 34, f:i < 6 ? 1 : -1 });   // f points toward the street
  function piece(p, lx, y, lz, w, h, d, c, mat, type, glow) {
    S(p.x + lx, y, p.z + lz * p.f, w, h, d, c, mat, type, glow);
    const col = colliders[colliders.length - 1]; p.parts.push(col); return col;
  }
  function sign(p, text) {
    if (p.sign) worldGroup.remove(p.sign);
    p.sign = makeNameSprite(text); p.sign.position.set(p.x, 12, p.z + 19 * p.f); p.sign.scale.set(12, 3, 1); worldGroup.add(p.sign);
  }
  function build(p, lv) {
    p.parts.forEach(c => worldGroup.remove(c.mesh)); colliders = colliders.filter(c => !p.parts.includes(c)); p.parts = [];
    if (!lv) return;
    const [d, v, c] = lv, n = d + v + c - 3, col = COL[p.i];
    piece(p, 0, .15, -4, 8, .3, 22, 0x334155, 'metal');                                   // conveyor
    [-4.5, 4.5].forEach(x => piece(p, x, .7, -4, .6, 1.4, 22, col, 'metal'));
    for (let i = 0; i < d; i++) { const x = i % 2 ? 6 : -6, z = -14 + Math.floor(i / 2) * 5; piece(p, x, 3, z, 1.2, 6, 1.2, 0x64748b, 'metal'); piece(p, x * .6, 6.5, z, 6, 1.6, 2.4, col, 'metal'); }
    for (let i = 1; i < v; i++) { const z = -10 + i * 2.2; [-4.5, 4.5].forEach(x => piece(p, x, 2.4, z, .6, 4.8, .6, 0xfacc15, 'metal')); piece(p, 0, 5, z, 9.6, .5, .6, 0xfacc15, 'neon', 'solid', 0x6b5200); }
    if (n >= 3) { [-15, 15].forEach(x => piece(p, x, 3, -2, 1, 6, 34, col, 'brick')); piece(p, 0, 3, -19, 31, 6, 1, col, 'brick'); }
    if (n >= 6) [-11, 11].forEach(x => { piece(p, x, 6, 15, 7, 12, 4, col, 'brick'); piece(p, x, 12.5, 15, 8, 1, 5, 0xf1f5f9, 'concrete'); });
    if (c >= 3) { piece(p, 10.5, 8, -9, 8, .8, 20, 0x9ca3af, 'wood'); for (let i = 0; i < 8; i++) piece(p, 10.5, (i + 1) / 2, 13 - i * 1.6, 5, i + 1, 1.6, 0xa3a2a5, 'concrete'); [-18, -8, 0].forEach(z => piece(p, 13.5, 4, z, 1, 8, 1, 0x64748b, 'metal')); }
    for (let i = 3; i <= c; i += 2) piece(p, 10.5, 10, -18 + i * 2, 4, 3, 3, 0xb98a52, 'wood');
    if (n >= 12) { piece(p, 0, 13, 15, 29, 1.5, 3, col, 'brick'); piece(p, 0, 15, 15, 6, 2.5, 1, 0xfacc15, 'neon', 'solid', 0x6b5200); }
    if (n >= 18) [-13, 13].forEach(x => piece(p, x, 9, -17, 4, 18, 4, col, 'metal'));
  }
  function claim(p) {
    mine = p; p.sig = ''; worldGroup.remove(p.claim.mesh); colliders = colliders.filter(c => c !== p.claim);
    const pad = (lx, lz, c, type, glow) => piece(p, lx, .3, lz, 4, .6, 4, c, 'neon', type, glow);
    const fixed = [pad(0, 9, 0x22c55e, 'collect_pad', 0x0d5a22), pad(-10, 3, 0x3b82f6, 'buy_d', 0x0a2a6e), pad(-10, 9, 0xeab308, 'buy_v', 0x6b5200), pad(-10, 15, 0xa855f7, 'buy_c', 0x35105e)];
    p.parts = p.parts.filter(c => !fixed.includes(c));   // pads stay while the base is rebuilt
    ty.at = p; labelPads(); toast('🏠 Plot ' + (p.i + 1) + ' is yours!');
  }
  function tycoon() {
    clear(); mine = null; plots = [];
    S(0, -1, 0, 240, 2, 130, 0x3f9b4f, 'grass'); S(0, .05, 0, 240, .1, 18, 0x3d4046, 'concrete');
    for (let x = -114; x <= 114; x += 38) [-9.5, 9.5].forEach(z => { S(x, 4, z, .8, 8, .8, 0x3b3d40, 'metal'); S(x, 8.5, z, 2, 1, 2, 0xfff2b0, 'neon', 'solid', 0x665500); });
    [-118, 118].forEach(x => arch(x, 0, 0, 14, 10, 0x475569));
    for (let i = 0; i < 12; i++) {
      const p = Object.assign(at(i), { i, parts:[], sig:'' });
      S(p.x, .1, p.z, 32, .2, 40, 0x6b7280, 'concrete'); S(p.x, .25, p.z + 21 * p.f, 10, .2, 2, COL[i], 'plastic');
      S(p.x, .5, p.z + 15 * p.f, 6, 1, 4, COL[i], 'neon', 'claim', 0x222222); p.claim = colliders[colliders.length - 1];
      sign(p, 'Plot ' + (i + 1) + ': step to claim'); plots.push(p);
    }
    player.spawn = [0, 2, 0];
  }
  const owner = p => [...remotePlayers].find(([, r]) => r.game === 'tycoon' && r.plot === p.i);
  setInterval(() => {
    if (state.activeGame !== 'tycoon') return;
    // if two people claimed the same plot at once, the lower id keeps it
    const clash = mine && owner(mine);
    if (clash && peer && clash[0] < peer.id) { toast('That plot was taken. Claim another.'); buildWorld('tycoon'); return; }
    plots.forEach(p => {
      const o = owner(p), lv = p === mine ? [ty.d, ty.v, ty.c] : o ? o[1].lv : null, name = p === mine ? state.name : o ? o[1].name : '';
      const sig = name + JSON.stringify(lv);
      if (sig !== p.sig) { p.sig = sig; build(p, lv); sign(p, name ? name + '’s Tycoon' : 'Plot ' + (p.i + 1) + ': step to claim'); }
    });
  }, 300);
  const basePad = padBuy;
  padBuy = c => { if (c.type === 'claim') { const p = plots.find(q => q.claim === c); if (p && !mine && !owner(p)) claim(p); return; } basePad(c); };
  const basePayload = myPayload;
  myPayload = () => Object.assign(basePayload(), state.activeGame === 'tycoon' && mine ? { plot:mine.i, lv:[ty.d, ty.v, ty.c] } : {});
  const basePeer = handlePeerData;
  handlePeerData = (id, d) => {
    basePeer(id, d);
    const r = d && d.type === 'state' && remotePlayers.get(id); if (!r) return;
    r.plot = Number.isInteger(d.plot) ? d.plot : null;
    r.lv = Array.isArray(d.lv) && d.lv.length === 3 ? d.lv.map(n => Math.max(1, Math.min(8, n | 0))) : [1, 1, 1];
  };

  // ---- other official maps ----
  const EXTRA = {
    obby() { arch(0, 0, 5, 14, 9, 0x2563eb); [-47, -92].forEach((z, i) => arch(0, 7 + i * 6.5, z, 16, 7, 0x0ea5e9));
      for (let z = -15; z >= -135; z -= 24) [-16, 16].forEach(x => pillar(x, -8, z, 14 + -z / 8, 0x64748b));
      [-9, 9].forEach(x => { S(x, 22, -154, 5, 12, 5, 0x94a3b8, 'brick'); S(x, 29, -154, 7, 2, 7, 0xef4444); }); S(0, 26, -155, 13, 3, 2, 0x94a3b8, 'brick'); },
    speedrun() { for (let k = 1; k <= 7; k++) arch(0, -1, -k * 18 - 6, 17, 11, k % 2 ? 0x0e7490 : 0x7c3aed); [-1, 1].forEach(s => { for (let k = 0; k < 8; k++) tower(s * 24, -k * 18, 8 + k % 3 * 5, 0x115e59); }); },
    tower() { [[-24,-24],[24,-24],[-24,24],[24,24]].forEach(o => tower(o[0], o[1], 26, 0x6b7280)); },
    survival() { [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([a, b]) => { S(a * 11, 6, b * 11, 8, .8, 8, 0x57534e, 'slate'); [-3, 3].forEach(x => [-3, 3].forEach(z => S(a * 11 + x, 3, b * 11 + z, .8, 6, .8, 0x44403c, 'metal'))); });
      [-22, 22].forEach(x => tower(x, 0, 14, 0x44403c)); },
    laser() { [-18, 18].forEach(x => { S(x, 6, 0, 7, .8, 26, 0x4c1d95, 'metal'); stairs(x, 21, 6, 0x6d28d9, -1.0); [-10, 0, 10].forEach(z => S(x, 3, z, 1, 6, 1, 0x312e81, 'metal')); });
      [[0,-8],[-8,8],[8,8]].forEach(o => { S(o[0], 2, o[1], 6, 4, 1.5, 0x5b21b6, 'metal'); S(o[0], 4.3, o[1], 6.4, .4, 1.8, 0xec4899, 'neon', 'solid', 0x5a0a30); }); },
    disco() { [[-30,-30],[30,-30],[-30,30],[30,30]].forEach(o => { S(o[0], 8, o[1], 3, 18, 3, 0x1e1b4b, 'metal'); S(o[0], 18, o[1], 6, 3, 6, 0xec4899, 'neon', 'solid', 0x5a0a30); });
      S(0, 1, -36, 34, 4, 9, 0x312e81, 'metal'); [-13, 13].forEach(x => S(x, 6, -37, 6, 6, 4, 0x111827, 'smooth')); },
    classic() { arch(0, 0, -34, 18, 10, 0x2563eb); [-60, 60].forEach(x => { tower(x, -60, 18, 0x9ca3af); tower(x, 60, 18, 0x9ca3af); }); S(0, 10, -64, 120, 1, 6, 0x8a5a35, 'wood'); [-30, 0, 30].forEach(x => pillar(x, 0, -64, 8.5, 0x78716c)); stairs(46, -48, 10, 0xa3a2a5, -1); S(50, 10, -64, 16, 1, 6, 0x8a5a35, 'wood'); },
    town() { clear(); S(0, -1, 0, 240, 2, 240, 0x58a04a, 'grass');
      S(0, .12, 0, 240, .25, 16, 0x3d4046, 'concrete'); S(0, .12, 0, 16, .25, 240, 0x3d4046, 'concrete');
      const parts = [], wall = ['#e8d9b5','#cfe3f5','#f0c9c9','#d9efd0','#f4e2a8','#e5d4f0'], roof = ['#b3412f','#2f6bb3','#7a2f3b','#3f7a3a','#8a5a35','#5b3a8a'];
      [-90, -55, -26, 26, 55, 90].forEach((x, i) => [-30, 30].forEach(z => { const h = PF.house(x, 0, z, wall[i], roof[(i + (z > 0 ? 3 : 0)) % 6]); parts.push(...(z > 0 ? rotParts(h, 180, x, z) : h)); parts.push(...PF.tree(x + 13, 0, z * 1.9)); }));
      [-100, -60, -22, 22, 60, 100].forEach(x => parts.push(...PF.lamp(x, 0, 11), ...PF.lamp(x, 0, -11)));
      parts.push(...PF.pond(-60, 0, -85), ...PF.campfire(55, 0, -85), ...PF.tent(68, 0, -82), ...PF.tower(-70, 0, 85), ...PF.bridge(60, 0, 85));
      buildParts(parts); arch(0, 0, -75, 20, 12, 0xb45309); player.spawn = [0, 2, 50];
      for (let i = 0; i < 16; i++) addPickup((Math.random() - .5) * 180, 2.2, i % 2 ? 4 : -4, 'cash', 5, 25); },
    flood() { clear(); S(0, -1, 0, 190, 2, 190, 0x7fae5a, 'grass'); buildParts(PF.house(0, 0, -14, '#e8d9b5', '#b3412f'));
      // one building per grid cell, so there is always a walkway between them
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        if (!i && !j) continue;
        const x = i * 34, z = j * 34, h = 6 + ((i * 7 + j * 13 + 50) % 5) * 6, c = [0xcfa66b,0xb9d4e8,0xd98f6b,0xb0c98a,0xe3c35a][(i + j + 10) % 5];
        S(x, h / 2, z, 11, h, 11, c, 'brick'); S(x, h + .5, z, 14, 1, 14, 0xf1f5f9);
        // jumpable steps wind up the outside to the roof
        for (let k = 0; k * 2 < h + 1; k++) { const side = (k / 3 | 0) % 4, t = (k % 3 - 1) * 5.6, q = [[t, 8.6], [8.6, -t], [-t, -8.6], [-8.6, t]][side]; S(x + q[0], Math.min(k * 2 + 1, h + .5), z + q[1], 3, 1, 3, 0x8a5a35, 'wood'); }
      } },
    coins() { clear(); S(0, -1, 0, 160, 2, 160, 0x6b8e4e, 'grass'); S(0, .1, 0, 18, .3, 18, 0xe8c15a, 'sand');
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, x = Math.cos(a) * 48, z = Math.sin(a) * 48; S(x, 6, z, 14, 1, 14, COL[i * 2]); [-6, 6].forEach(o => [-6, 6].forEach(q => S(x + o, 3, z + q, 1.5, 6, 1.5, 0x8a5a35, 'wood'))); stairs(x, z + 16, 6, 0xa3a2a5, -1);
        for (let k = 0; k < 3; k++) addPickup(x - 4 + k * 4, 8.5, z, 'cash', 4, 14); }
      [0, 1, 2, 3].forEach(i => arch(Math.cos(i * Math.PI / 2 + .5) * 22, 0, Math.sin(i * Math.PI / 2 + .5) * 22, 9, 7, 0xb45309));
      for (let i = 0; i < 28; i++) { const a = i * 2.4, r = 14 + i * 2.2; addPickup(Math.cos(a) * r, 2.2, Math.sin(a) * r, 'cash', 2, 12); } }
  };
  const base = buildWorld;
  buildWorld = mode => { base(mode); if (mode === 'tycoon') tycoon(); else if (EXTRA[mode]) EXTRA[mode](); };
})();
