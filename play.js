// Full-body collision, ladders, swimming pools and per-level music.
(() => {
  const R = 1.0, H = 5, STEP = 1.2;
  let water = [], ladders = [];
  function frame(c) {
    const co = Math.cos(c.ry || 0), si = Math.sin(c.ry || 0), dx = player.pos.x - c.x, dz = player.pos.z - c.z, lx = dx * co - dz * si, lz = dx * si + dz * co;
    const bot = c.y - c.h / 2, top = c.wedge ? bot + c.h * Math.max(0, Math.min(1, .5 - lx / c.w)) : c.y + c.h / 2;
    return { co, si, lx, lz, bot, top, hit:Math.abs(lx) < c.w / 2 + R && Math.abs(lz) < c.d / 2 + R };
  }
  const inside = z => Math.abs(player.pos.x - z.x) < z.w / 2 && Math.abs(player.pos.z - z.z) < z.d / 2;
  window.movePlayer = dt => {
    const p = player.pos, v = player.vel;
    if (!player.fly) {
      if (water.length) player.swim = water.some(w => inside(w) && p.y + .5 < w.top);
      player.climbing = ladders.some(l => inside(l) && p.y < l.top && p.y + H > l.bot);
      if (player.climbing)
        v.y = keys.KeyC ? -9 : keys.Space || Math.hypot(v.x, v.z) > 1 ? 10 : 0;
    }
    const wasGrounded = player.grounded; player.standing = null; player.grounded = false;
    // small steps, so a fast fall can never jump past a block
    const n = Math.max(1, Math.ceil(v.length() * dt / .4)), h = dt / n;
    for (let i = 0; i < n; i++) {
      p.x += v.x * h; p.z += v.z * h;
      if (!player.fly) for (const c of colliders) {   // sides: anything from feet to head
        if (c.dead || c.noCollide) continue;
        const f = frame(c); if (!f.hit || p.y >= f.top - .02 || p.y + H <= f.bot + .02) continue;
        if (f.top - p.y <= STEP && (v.y <= 0 || wasGrounded)) { p.y = f.top; continue; }
        const ex = c.w / 2 + R - Math.abs(f.lx), ez = c.d / 2 + R - Math.abs(f.lz); let x = f.lx, z = f.lz;
        if (ex < ez) x = (x < 0 ? -1 : 1) * (c.w / 2 + R); else z = (z < 0 ? -1 : 1) * (c.d / 2 + R);
        p.x = c.x + x * f.co + z * f.si; p.z = c.z - x * f.si + z * f.co;
        if (c.type === 'kill') { touch(c, f.top); return; }
      }
      const was = p.y; p.y += v.y * h;
      for (const c of colliders) {   // floors, ceilings and trigger zones
        if (c.dead) continue;
        const f = frame(c);
        if (c.noCollide) { if (c.type !== 'solid' && f.hit && p.y + 4 > f.bot && p.y < f.top + 1 && touch(c, f.top)) return; continue; }
        if (player.fly || !f.hit) continue;
        if (v.y <= 0 && p.y <= f.top + .02 && was >= f.top - .05) {
          p.y = f.top; v.y = 0; player.grounded = true; player.standing = c;
          if (touch(c, f.top)) return;
        } else if (v.y > 0 && was + H <= f.bot + .05 && p.y + H > f.bot) { p.y = f.bot - H; v.y = 0; if (c.type === 'kill') { touch(c, f.top); return; } }
      }
    }
  };

  const S = (x, y, z, w, h, d, c, extra) => addSolid(x, y, z, w, h, d, c, 'solid', 0, 'plastic', extra);
  function ladder(x, z, bot, top) {
    [-1, 1].forEach(s => S(x + s * 1.1, (bot + top) / 2, z, .3, top - bot, .3, 0x8a5a35, { noCollide:true }));
    for (let y = bot + .8; y < top; y += 1.1) S(x, y, z, 2.2, .25, .25, 0xfacc15, { noCollide:true });
    ladders.push({ x, z, w:3.4, d:3.4, bot, top });
  }
  function pool(x, z, w, d) {
    [[0, -d / 2, w + 1, 1], [0, d / 2, w + 1, 1], [-w / 2, 0, 1, d - 1], [w / 2, 0, 1, d - 1]].forEach(a => S(x + a[0], 2, z + a[1], a[2], 4, a[3], 0xe2e8f0));
    for (let i = 0; i < 4; i++) S(x, (i + 1) / 2, z + d / 2 + 5.5 - i * 1.5, 6, i + 1, 1.5, 0xa3a2a5);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w - 1, 3.6, d - 1), new THREE.MeshLambertMaterial({ color:0x2b8cff, transparent:true, opacity:.55, depthWrite:false }));
    m.position.set(x, 1.8, z); m.raycast = () => {}; worldGroup.add(m); water.push({ x, z, w:w - 1, d:d - 1, top:3.6 });
  }
  const EXTRA = {
    classic() { pool(-20, 60, 28, 20); [[-60, -60], [60, -60], [-60, 60], [60, 60]].forEach(([x, z]) => ladder(x, z + (z < 0 ? 5 : -5), 0, 20)); },
    town() { pool(-30, 88, 26, 18); },
    coins() { pool(0, -66, 22, 16); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ladder(Math.cos(a) * 48, Math.sin(a) * 48 - 7.6, 0, 8); } },
    flood() { for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i || j) ladder(i * 34 - 4, j * 34 + 7.8, 0, 8.5 + ((i * 7 + j * 13 + 50) % 5) * 6); },
    survival() { [[-11, -11], [11, -11], [-11, 11], [11, 11]].forEach(([x, z]) => ladder(x, z + 4.6, 0, 8)); },
    speedrun() { [-24, 24].forEach(x => ladder(x, 4.2, 0, 10)); },
    tower() { [[-24, -24], [24, -24], [-24, 24], [24, 24]].forEach(([x, z]) => ladder(x, z + 5, 0, 28)); }
  };

  // ---- music: made in the browser, so there are no audio files to upload ----
  // [beats per minute, root note, wave, melody]
  const SONG = { obby:[128,60,'square',[0,4,7,12,9,7,4,7]], speedrun:[160,57,'sawtooth',[0,0,7,10,12,10,7,3]], tower:[112,55,'triangle',[0,3,7,10,12,15,14,10]],
    tycoon:[104,62,'triangle',[0,4,7,9,7,4,2,4]], survival:[140,45,'sawtooth',[0,1,0,6,0,1,7,6]], laser:[132,48,'square',[0,12,3,12,7,12,10,12]],
    classic:[96,60,'triangle',[0,2,4,7,9,7,4,2]], town:[92,65,'sine',[0,4,7,11,9,7,5,2]], coins:[120,67,'square',[0,7,4,7,2,9,5,9]],
    flood:[100,50,'triangle',[0,7,3,7,5,8,7,3]], disco:[118,57,'square',[0,12,0,12,5,17,7,19]] };
  let ac = null, out = null, beat = 0, next = 0;
  function note(midi, at, len, type, vol) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.001, at + len); o.connect(g); g.connect(out); o.start(at); o.stop(at + len);
  }
  const unlock = () => { if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); out = ac.createGain(); out.gain.value = volume / 10; out.connect(ac.destination); } if (ac.state === 'suspended') ac.resume(); };
  ['pointerdown', 'keydown'].forEach(e => addEventListener(e, unlock, true));
  // volume 0-10, set from the slider in the in-game Settings tab
  let volume = 5; try { const v = localStorage.getItem('bv_volume'); if (v !== null) volume = Math.max(0, Math.min(10, +v || 0)); } catch (_) {}
  const setVolume = v => { volume = v; if (out) out.gain.value = v / 10; try { localStorage.setItem('bv_volume', v); } catch (_) {} };
  const basePause = renderPause;
  renderPause = () => {
    basePause(); if (pTab !== 'settings') return;
    const row = document.createElement('div'); row.className = 'srow';
    row.innerHTML = '<span>Volume <b id="s-vol-n">' + volume + '</b></span><input id="s-vol" type="range" min="0" max="10" step="1" value="' + volume + '" style="width:160px">';
    $('p-body').append(row);
    $('s-vol').oninput = e => { setVolume(+e.target.value); $('s-vol-n').textContent = volume; };
  };
  setInterval(() => {
    if (!ac || !volume || !state.activeGame || document.hidden) { next = 0; return; }
    const [bpm, root, wave, mel] = SONG[state.activeGame] || SONG.classic, len = 30 / bpm;
    if (next < ac.currentTime) next = ac.currentTime + .05;
    for (; next < ac.currentTime + .3; next += len, beat++) {
      note(root + mel[beat % 8] + (beat % 32 >= 16 ? 5 : 0), next, len * .9, wave, .07);
      if (beat % 4 === 0) note(root - 24 + (beat % 32 >= 16 ? 5 : 0), next, len * 3, 'triangle', .18);
    }
  }, 100);

  const base = buildWorld;
  buildWorld = mode => { water = []; ladders = []; base(mode); if (EXTRA[mode]) EXTRA[mode](); };
})();
