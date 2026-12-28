// Detailed clothing, hair and accessories. Load after looks.js. Uploaded/UGC items are left as they were.
(() => {
  const PI = Math.PI, V = (x, y) => new THREE.Vector2(x, y);
  const MC = {}, GC = {};
  const mat = (c, shine = 8, glow = 0, map) => MC[[c, shine, glow, map && map.uuid]] ||= new THREE.MeshPhongMaterial({ color:c, shininess:shine, specular:shine > 40 ? 0x999999 : 0x111111, emissive:glow, map:map || null, side:THREE.DoubleSide });
  const geo = (key, make) => GC[key] ||= make();
  const add = (p, g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.frustumCulled = false; p.add(o); return o; };
  const box = (w, h, d) => geo('b' + [w, h, d], () => new THREE.BoxGeometry(w, h, d));
  const ball = r => geo('s' + r, () => new THREE.SphereGeometry(r, 20, 14));
  const cone = (r, h, s = 8) => geo('c' + [r, h, s], () => new THREE.ConeGeometry(r, h, s));
  const tor = (r, t, arc = PI * 2) => geo('t' + [r, t, arc], () => new THREE.TorusGeometry(r, t, 10, 40, arc));
  const lathe = pts => geo('l' + pts, () => new THREE.LatheGeometry(pts.map(p => V(p[0], p[1])), 40));
  const tube = (pts, r) => geo('u' + pts + r, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 24, r, 8));
  const tint = (hex, f) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();

  let weave;
  const straw = () => { if (weave) return weave; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#e6c36a'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) { g.fillStyle = (x + y) % 16 ? '#cda24a' : '#f4da91'; g.fillRect(x, y, 7, (x + y) % 16 ? 3 : 6); }
    weave = new THREE.CanvasTexture(c); weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(6, 3); return weave; };

  const HATS = {
    acc_tophat(p) { const m = mat('#17171c', 45);
      add(p, lathe([[0,5.27],[1.02,5.27],[1.14,5.36],[1.1,5.39],[.98,5.33],[.7,5.34],[.66,5.6],[.74,6.3],[.68,6.35],[0,6.36]]), m);
      add(p, lathe([[.695,5.38],[.685,5.62]]), mat('#9f1239', 60)); add(p, box(.24,.2,.06), mat('#facc15', 90), 0, 5.5, -.7); add(p, box(.12,.09,.07), m, 0, 5.5, -.71); },
    acc_crown(p) { const gold = mat('#f7c21a', 100, 0x3a2800), gems = ['#e11d48','#2563eb','#10b981'];
      add(p, lathe([[.66,5.24],[.72,5.24],[.76,5.52],[.71,5.52],[.66,5.24]]), gold); add(p, tor(.72,.045), gold, 0, 5.27, 0, PI/2); add(p, tor(.755,.035), gold, 0, 5.52, 0, PI/2);
      for (let i = 0; i < 8; i++) { const a = i*PI/4, s = Math.sin(a), c = -Math.cos(a), h = i%2 ? .28 : .46;
        add(p, cone(.14,h,4), gold, s*.73, 5.52+h/2, c*.73, 0, -a); add(p, ball(.055), mat('#fffbeb', 100, 0x333333), s*.73, 5.55+h, c*.73);
        add(p, geo('gem', () => new THREE.OctahedronGeometry(.09)), mat(gems[i%3], 120, 0x220011), s*.76, 5.39, c*.76, 0, -a); }
      add(p, lathe([[0,5.72],[.45,5.62],[.66,5.3]]), mat('#881337', 12)); },
    acc_fedora(p) { const m = mat('#4a3830', 6);
      add(p, lathe([[0,5.22],[.7,5.22],[1.08,5.2],[1.22,5.3],[1.18,5.32],[1.04,5.27],[.72,5.3],[.66,5.75],[.54,5.92],[.3,5.86],[0,5.8]]), m).scale.set(1,1,1.04);
      add(p, lathe([[.73,5.3],[.695,5.52]]), mat('#991b1b', 40)); add(p, box(.06,.22,.28), mat('#7f1d1d', 40), .73, 5.41, 0); add(p, cone(.07,.55,5), mat('#f59e0b', 30), .77, 5.68, .06, .35, 0, -.2); },
    acc_cap(p) { const red = mat('#dc2626', 20), white = mat('#f8fafc', 20);
      add(p, lathe([[.73,5.14],[.74,5.34],[.62,5.56],[.35,5.68],[0,5.71]]), red); add(p, ball(.08), white, 0, 5.72);
      add(p, geo('bill', () => new THREE.CylinderGeometry(.66,.66,.06,28,1,false,PI/2,PI)), red, 0, 5.17, -.55, .08).scale.set(1,1,1.05);
      for (let i = 0; i < 6; i++) add(p, tube([[.735,5.34,0],[.62,5.565,0],[.35,5.69,0],[0,5.72,0]], .012), mat('#991b1b'), 0,0,0, 0, i*PI/3 + PI/6);
      add(p, geo('logo', () => new THREE.CircleGeometry(.18,24)), white, 0, 5.4, -.735, .25, PI); add(p, box(.06,.2,.02), red, 0, 5.4, -.76, -.25); },
    acc_cowboy(p) { const m = mat('#8b5a2b', 14);
      const g = geo('cow', () => { const l = lathe([[0,5.26],[.66,5.26],[1.0,5.26],[1.46,5.28],[1.49,5.32],[1.4,5.33],[.72,5.33],[.62,5.86],[.45,6.02],[.2,5.92],[0,5.86]]).clone(), a = l.attributes.position;
        for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i), r = Math.hypot(x, z); if (r > .8) a.setY(i, a.getY(i) + Math.pow(Math.abs(x)/1.49, 3)*.5 - Math.pow(Math.abs(z)/1.49, 2)*.1); }
        l.computeVertexNormals(); return l; });
      add(p, g, m); add(p, lathe([[.73,5.34],[.7,5.5]]), mat('#3b2314', 30)); for (let i = 0; i < 10; i++) add(p, ball(.035), mat('#e2e8f0', 100), Math.sin(i*PI/5)*.725, 5.42, Math.cos(i*PI/5)*.725); },
    acc_straw(p) { const m = mat('#ffffff', 6, 0, straw());
      add(p, lathe([[0,5.25],[.7,5.27],[1.34,5.18],[1.36,5.22],[.74,5.34],[.66,5.7],[.5,5.82],[0,5.85]]), m);
      add(p, lathe([[.735,5.36],[.7,5.53]]), mat('#b45309', 25)); [-1,1].forEach(s => add(p, box(.16,.5,.03), mat('#b45309', 25), s*.12, 5.2, .9, -.5, 0, s*.3)); },
    acc_viking(p) { const steel = mat('#8d97a5', 90), bronze = mat('#b7791f', 80), horn = mat('#f3ead0', 35);
      add(p, lathe([[.75,5.05],[.74,5.34],[.6,5.62],[.32,5.76],[0,5.8]]), steel); add(p, tor(.755,.065), bronze, 0, 5.1, 0, PI/2);
      [0, PI/2].forEach(r => add(p, tor(.73,.045,PI), bronze, 0, 5.08, 0, 0, r).scale.set(1,.99,1));
      for (let i = 0; i < 12; i++) add(p, ball(.045), steel, Math.sin(i*PI/6)*.81, 5.1, Math.cos(i*PI/6)*.81);
      add(p, box(.13,.42,.07), bronze, 0, 4.9, -.76);
      [-1,1].forEach(s => { const path = [[.68,5.3,0],[1.02,5.35,0],[1.24,5.6,-.04],[1.22,5.98,-.1]];
        for (let i = 0; i < 3; i++) { const a = new THREE.Vector3(...path[i]), b = new THREE.Vector3(...path[i+1]); a.x *= s; b.x *= s; const d = b.clone().sub(a), len = d.length();
          const o = add(p, geo('h' + i + len, () => new THREE.CylinderGeometry([.12,.07,.005][i], [.19,.12,.07][i], len + .05, 14)), horn); o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), d.normalize()); }
        add(p, tor(.18,.04), bronze, s*.78, 5.31, 0, 0, PI/2 - s*.15); }); },
    acc_phones(p) { const shell = mat('#18181b', 70), pad = mat('#3f3f46', 4), lit = mat('#22d3ee', 90, 0x0e7490);
      add(p, tor(.8,.07,PI), shell, 0, 4.66).scale.set(1,1.06,1); add(p, tor(.79,.09,PI*.5), pad, 0, 4.66, 0, 0, 0, PI/4).scale.set(1,1.04,1);
      [-1,1].forEach(s => { add(p, geo('cup', () => new THREE.CylinderGeometry(.33,.36,.24,28)), shell, s*.8, 4.64, 0, 0, 0, PI/2); add(p, tor(.25,.09), pad, s*.68, 4.64, 0, 0, PI/2); add(p, tor(.2,.028), lit, s*.93, 4.64, 0, 0, PI/2); add(p, ball(.08), lit, s*.92, 4.64); });
      add(p, tube([[-.8,4.5,-.15],[-.75,4.2,-.6],[-.3,4.22,-.75]], .03), shell); add(p, ball(.08), pad, -.3, 4.22, -.75); },
    acc_wizard(p) { const robe = mat('#4c1d95', 25), gold = mat('#fde047', 80, 0x6b5200);
      add(p, lathe([[0,5.24],[.72,5.26],[1.3,5.2],[1.32,5.25],[.74,5.34],[.56,5.8],[.4,6.2],[.24,6.55],[.1,6.8],[0,6.82]]), robe);
      add(p, tube([[0,6.72,0],[0,6.95,.12],[.08,6.95,.38],[.14,6.78,.5]], .07), robe); add(p, ball(.11), gold, .14, 6.76, .51);
      add(p, lathe([[.755,5.34],[.69,5.52]]), gold); add(p, box(.2,.2,.05), mat('#22d3ee', 100, 0x155e75), 0, 5.43, -.74, -.3, 0, PI/4);
      [[0,5.75,.6],[1.9,5.95,.52],[-1.7,6.2,.42],[3.3,5.7,.62],[.7,6.4,.34]].forEach(([a,y,r], i) => add(p, geo('star' + i%2, () => new THREE.OctahedronGeometry(i%2 ? .07 : .11)), gold, Math.sin(a)*r, y, -Math.cos(a)*r).scale.set(1,1.3,.5)); },
    acc_halo(p) { const h = add(p, tor(.62,.075), mat('#fff3a3', 100, 0xd9a400), 0, 5.72, 0, PI/2);
      const glow = add(h, tor(.62,.19), geo('glow', () => new THREE.MeshBasicMaterial({ color:0xfde047, transparent:true, opacity:.22, depthWrite:false }))); glow.castShadow = false;
      h.onBeforeRender = () => { h.position.y = 5.72 + Math.sin(performance.now()/500)*.06; }; },
    acc_antlers(p) { const m = mat('#8b5a2b', 12);
      [-1,1].forEach(s => { const t = (pts, r) => add(p, tube(pts.map(q => [q[0]*s, q[1], q[2]]), r), m), tip = (x,y,z) => add(p, ball(.05), mat('#d9b48a'), x*s, y, z);
        t([[.35,5.15,0],[.55,5.55,0],[.9,5.8,.05],[1.05,6.25,0]], .085); t([[.55,5.55,0],[.55,5.85,-.2],[.45,6.1,-.25]], .06); t([[.9,5.8,.05],[1.25,5.9,.05],[1.45,6.15,0]], .055);
        tip(1.05,6.25,0); tip(.45,6.1,-.25); tip(1.45,6.15,0); add(p, cone(.11,.34,8), m, s*.72, 5.12, .1, 0, 0, -s*1.1); }); },
    acc_visor(p) { const band = (r, h, y, m, key) => add(p, geo(key, () => new THREE.CylinderGeometry(r,r,h,40,1,true,PI*.6,PI*.8)), m, 0, y);
      band(.71, .34, 4.78, geo('lens', () => new THREE.MeshPhongMaterial({ color:0x38bdf8, emissive:0x0c5a85, shininess:120, transparent:true, opacity:.82, side:THREE.DoubleSide })), 'v1');
      band(.725, .05, 4.96, mat('#e2e8f0', 100), 'v2'); band(.725, .05, 4.6, mat('#e2e8f0', 100), 'v3'); band(.718, .025, 4.81, mat('#e0f2fe', 100, 0x7dd3fc), 'v4');
      [-1,1].forEach(s => { add(p, box(.14,.3,.34), mat('#1f2937', 60), s*.68, 4.78, -.14); add(p, ball(.06), mat('#22d3ee', 90, 0x0891b2), s*.76, 4.78, -.14); }); }
  };
  function cape(p) {
    const g = new THREE.PlaneGeometry(2, 3, 20, 20), a = g.attributes.position, base = [];
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), t = .5 - a.getY(i)/3; base.push([x*(.85 + t*.4), 4.08 - t*3, t]); }
    const wave = time => { base.forEach(([x,y,t], i) => a.setXYZ(i, x, y, .58 + t*.5 + Math.sin(x*6 + time*2)*.09*t + Math.sin(time*1.6 + t*3)*.1*t)); a.needsUpdate = true; g.computeVertexNormals(); };
    wave(0); const c = add(p, g, mat('#c81e1e', 30)); c.onBeforeRender = () => wave(performance.now()/1000);
    const gold = mat('#f7c21a', 100, 0x3a2800);
    add(p, tube([[-.85,4.08,.56],[0,4.0,.6],[.85,4.08,.56]], .07), gold);
    [-1,1].forEach(s => { add(p, tube([[s*.85,4.08,.56],[s*.8,4.2,0],[s*.6,4.0,-.55]], .05), gold); add(p, ball(.13), gold, s*.6, 4.0, -.55); add(p, ball(.06), mat('#dc2626', 100), s*.6, 4.0, -.66); });
  }
  function hair(p, it) {
    const c = it.color || '#451a03', m = mat(c, 30), hi = mat(tint(c, 1.35), 40), lo = mat(tint(c, .7), 20);
    const shell = (key, ph, len, th) => add(p, geo(key, () => new THREE.SphereGeometry(.745, 32, 18, ph, len, 0, th)), m, 0, 4.68, .02);
    shell('top', 0, PI*2, PI*.34); shell('back', -.3, PI + .6, PI*.68);
    const spike = (yaw, pitch, len, r, mm, lift = 0) => { const d = new THREE.Vector3(Math.sin(yaw)*Math.sin(pitch), Math.cos(pitch), Math.cos(yaw)*Math.sin(pitch)), o = add(p, cone(r, len, 6), mm);
      o.position.set(0, 4.68 + lift, .02).addScaledVector(d, .66 + len*.3); o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), d); };
    const lock = (pts, r, mm) => { add(p, tube(pts, r), mm); add(p, ball(r), mm, ...pts[0]); add(p, ball(r*.95), mm, ...pts[pts.length-1]); };
    if (it.id === 'hair_blonde') {
      for (let i = 0; i < 9; i++) { const z = -.5 + i*.12, mm = [m, hi, lo][i%3]; lock([[.55, 5.05, z+.1],[.2, 5.4 - Math.abs(z)*.2, z],[-.35, 5.36 - Math.abs(z)*.2, z - .04],[-.72, 4.9, z + .08]], .11, mm); }
      lock([[.4,5.2,-.55],[-.05,5.42,-.68],[-.5,5.22,-.64],[-.72,4.85,-.4]], .13, hi);
    } else {
      const anime = it.id === 'hair_cyan', len = anime ? .62 : .4;
      [[.0,1],[.42,6],[.82,9],[1.2,11]].forEach(([pitch, n], row) => { for (let i = 0; i < n; i++) { const yaw = (i + row*.37)*PI*2/n; if (Math.cos(yaw) < -.3 && pitch > .9) continue; spike(yaw, pitch, len*(1 + (i%3)*.18), anime ? .19 : .17, [m, hi, m, lo][(i+row)%4]); } });
      for (let i = -3; i <= 3; i++) add(p, cone(.11, (anime ? .42 : .26) - Math.abs(i)*.02, 5), i%2 ? hi : m, i*.15, 5.06 - (anime ? .05 : 0), -.66 + Math.abs(i)*.04, PI - .15, 0, -i*.12 - .12);
      if (anime) [-1,1].forEach(s => { lock([[s*.62,5.0,-.3],[s*.72,4.55,-.32],[s*.64,4.1,-.42]], .09, hi); for (let i = 0; i < 4; i++) add(p, cone(.16,.7,5), i%2 ? lo : m, s*(.12 + i*.15), 4.35, .62 - i*.05, PI + .25, 0, s*i*.12); });
    }
  }

  // ---- clothing, painted straight onto the 585x559 template (rendered at 2x) ----
  const BUILT = new Set(CATALOG.filter(i => (i.cat === 'shirt' || i.cat === 'pants') && !i.hidden).map(i => i.id));
  const oldPaint = paintCloth;
  paintCloth = function (g, it, isPants, clip, again) {
    if (!it || !BUILT.has(it.id) || it.imgData || MANIFEST.textures[it.id]) return oldPaint(g, it, isPants, clip, again);
    const id = it.id, col = it.color, acc = (isPants ? it.accent : it.stripe) || '#fff', dark = tint(col, .65), light = tint(col, 1.3);
    const R = (x,y,w,h,c) => { g.fillStyle = c; g.fillRect(x,y,w,h); };
    const L = (pts, c, w = 1.5, dash = []) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); pts.forEach((p,i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); g.setLineDash([]); };
    const P = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach((p,i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.fill(); };
    const O = (x,y,r,c) => { g.fillStyle = c; g.beginPath(); g.arc(x,y,r,0,PI*2); g.fill(); };
    // base fabric: pattern, grain and soft shading for one face
    const fabric = ([x,y,w,h]) => {
      g.save(); g.beginPath(); g.rect(x,y,w,h); g.clip(); R(x,y,w,h,col);
      if (it.pat === 'plaid' || id === 'pants_plaid') { g.globalAlpha = .5; for (let i = 6; i < w; i += 26) R(x+i,y,10,h,acc); for (let j = 8; j < h; j += 26) R(x,y+j,w,10,acc); g.globalAlpha = .45; for (let i = 19; i < w; i += 26) R(x+i,y,2,h,'#fff'); for (let j = 21; j < h; j += 26) R(x,y+j,w,2,'#fff'); g.globalAlpha = 1; }
      else if (it.pat === 'checker') { for (let j = 0; j*16 < h; j++) for (let i = 0; i*16 < w; i++) if ((i+j)%2) R(x+i*16,y+j*16,16,16,acc); }
      else if (it.pat === 'camo') { const cs = [acc, tint(col,.45), tint(col,1.45)]; for (let i = 0; i < w*h/170; i++) { const a = (i*73 + i*i*7)%w, b = (i*131 + i*i*3)%h; g.fillStyle = cs[i%3]; g.beginPath(); g.ellipse(x+a, y+b, 5 + i%8, 3 + i%5, i, 0, PI*2); g.fill(); } }
      else if (id === 'shirt_stripes') { for (let j = 10; j < h; j += 22) { R(x,y+j,w,10,acc); R(x,y+j+10,w,2,'rgba(0,0,0,.18)'); } }
      for (let i = 0; i < w*h/14; i++) R(x + (i*47 + i*i*13)%w, y + (i*29 + i*i*5)%h, 1, it.pat === 'denim' ? 3 : 1, i%2 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.11)');
      let s = g.createLinearGradient(x,0,x+w,0); s.addColorStop(0,'rgba(0,0,0,.28)'); s.addColorStop(.22,'rgba(0,0,0,0)'); s.addColorStop(.5,'rgba(255,255,255,.07)'); s.addColorStop(.78,'rgba(0,0,0,0)'); s.addColorStop(1,'rgba(0,0,0,.28)'); g.fillStyle = s; g.fillRect(x,y,w,h);
      s = g.createLinearGradient(0,y,0,y+h); s.addColorStop(0,'rgba(255,255,255,.1)'); s.addColorStop(1,'rgba(0,0,0,.18)'); g.fillStyle = s; g.fillRect(x,y,w,h); g.restore();
    };
    g.save(); g.beginPath(); clip.forEach(r => g.rect(...r)); g.clip();
    const T = TPL.torso, limbs = [TPL.rightLimb, TPL.leftLimb], sides = ['front','back','left','right'];
    if (!isPants) {
      const short = ['shirt_none','shirt_stripes','shirt_jersey','shirt_check'].includes(id);
      Object.values(T).forEach(fabric);
      limbs.forEach(l => { sides.forEach(k => { const [x,y,w] = l[k], h = short ? 52 : 104; fabric([x,y,w,h]); R(x,y+h-9,w,9, short || id === 'shirt_suit' ? (id === 'shirt_suit' ? '#f8fafc' : acc) : dark); L([[x,y+h-10],[x+w,y+h-10]], light, 1, [3,3]); R(x,y+h,w,3,'rgba(0,0,0,.25)');
          if (!short) for (let j = 46; j < 70; j += 9) L([[x+8,y+j],[x+w/2,y+j+5],[x+w-10,y+j]], 'rgba(0,0,0,.22)', 2); }); fabric(l.up); });
      const [x,y] = T.front, cx = x + 64, neck = () => { g.strokeStyle = dark; g.lineWidth = 7; g.beginPath(); g.arc(cx, y-4, 24, 0, PI); g.stroke(); };
      if (id === 'shirt_suit') {
        P([[cx-24,y],[cx+24,y],[cx,y+76]], '#f8fafc'); P([[cx-24,y],[cx-40,y+22],[cx-6,y+78],[cx,y+76]], '#27272a'); P([[cx+24,y],[cx+40,y+22],[cx+6,y+78],[cx,y+76]], '#27272a');
        P([[cx-18,y+4],[cx,y+12],[cx-18,y+22]], acc); P([[cx+18,y+4],[cx,y+12],[cx+18,y+22]], acc); O(cx,y+13,5,tint(acc,.75));
        [34,48,62].forEach(j => O(cx,y+j,2.5,'#111')); [90,108].forEach(j => O(cx,y+j,4,acc)); L([[cx-44,y+50],[cx-24,y+50]], '#f8fafc', 5); L([[cx,y+80],[cx,y+128]], '#000');
      } else if (id.startsWith('shirt_hoodie')) {
        g.fillStyle = dark; g.beginPath(); g.ellipse(cx, y+2, 34, 20, 0, 0, PI); g.fill(); g.fillStyle = tint(col,.4); g.beginPath(); g.ellipse(cx, y, 22, 12, 0, 0, PI); g.fill();
        [-1,1].forEach(s => { L([[cx+s*12,y+16],[cx+s*15,y+40],[cx+s*11,y+60]], acc, 3); R(cx+s*11-3,y+58,6,10,'#e5e7eb'); });
        P([[cx-30,y+74],[cx+30,y+74],[cx+46,y+108],[cx-46,y+108]], dark); L([[cx-30,y+78],[cx+30,y+78],[cx+42,y+104],[cx-42,y+104],[cx-30,y+78]], light, 1, [3,3]); R(x,y+116,128,12,tint(col,.8)); for (let i = 2; i < 128; i += 6) R(x+i,y+116,2,12,dark);
        if (id === 'shirt_hoodie') { L([[x,y+112],[x+128,y+112]], acc, 3); P([[cx+4,y+40],[cx-8,y+60],[cx,y+60],[cx-4,y+72],[cx+10,y+52],[cx+2,y+52]], acc); }
      } else if (id === 'shirt_plaid' || id === 'shirt_camo') {
        if (id === 'shirt_camo') { L([[cx,y],[cx,y+128]], '#111', 4); L([[cx,y],[cx,y+128]], '#9ca3af', 2, [2,2]); } else { R(cx-7,y,14,128,dark); [24,46,68,90,112].forEach(j => { O(cx,y+j,3.5,'#f1f5f9'); O(cx,y+j,1,'#334155'); }); }
        P([[cx-26,y],[cx,y+10],[cx-18,y+28]], light); P([[cx+26,y],[cx,y+10],[cx+18,y+28]], light);
        [-1,1].forEach(s => { const px = cx + s*34 - 17; R(px,y+44,34,32,'rgba(0,0,0,.14)'); L([[px,y+44],[px+34,y+44],[px+34,y+76],[px,y+76],[px,y+44]], dark, 2); R(px-1,y+42,36,10,dark); O(px+17,y+48,2.5,'#e5e7eb'); });
      } else {
        neck();
        if (id === 'shirt_jersey') { [T.front, T.back].forEach(([a,b]) => { g.textAlign = 'center'; g.font = 'bold 56px sans-serif'; g.lineWidth = 7; g.strokeStyle = acc; g.strokeText('10', a+64, b+90); g.fillStyle = '#fff'; g.fillText('10', a+64, b+90); R(a,b+106,128,7,acc); R(a,b+117,128,4,'#fff'); }); g.font = 'bold 15px sans-serif'; g.fillText('BLOCKY', T.back[0]+64, T.back[1]+32); }
        if (id === 'shirt_none') { O(cx+28,y+36,10,'#fff'); R(cx+23,y+31,10,10,col); }
        L([[x,y+121],[x+128,y+121]], light, 1, [3,3]);
      }
    } else if (clip === TPL_TORSO) {
      ['front','back','left','right'].forEach(k => { const [x,y,w,h] = T[k]; fabric([x,y+h-32,w,32]); R(x,y+h-32,w,11,'#1c1917'); L([[x,y+h-30],[x+w,y+h-30]], '#57534e', 1, [3,3]); for (let i = 10; i < w; i += 30) R(x+i,y+h-34,6,16,dark); });
      fabric(T.down); const [x,y] = T.front; R(x+52,y+95,24,13,id === 'pants_cargo' ? acc : '#cbd5e1'); R(x+57,y+98,14,7,'#1c1917'); L([[x+64,y+108],[x+64,y+128]], dark, 2);
    } else {
      limbs.forEach(l => { fabric(l.up); sides.forEach(k => { const [x,y,w,h] = l[k]; fabric([x,y,w,h]);
        L([[x+5,y],[x+5,y+h-28]], tint(col,.5), 2); L([[x+8,y],[x+8,y+h-28]], acc, 1, [4,3]);
        for (let j = 56; j < 72; j += 7) L([[x+10,y+j],[x+w/2,y+j+4],[x+w-12,y+j-1]], 'rgba(0,0,0,.25)', 2);
        if (k === 'front' && (id === 'pants_jeans' || id === 'pants_denim')) { L([[x+12,y],[x+18,y+18],[x+w-6,y+22]], acc, 1.5, [4,2]); O(x+w-9,y+21,2,'#d97706'); g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.ellipse(x+w/2,y+54,17,30,0,0,PI*2); g.fill(); }
        if (id === 'pants_cargo' || id === 'pants_camo') { R(x+12,y+40,42,34,'rgba(0,0,0,.18)'); R(x+11,y+38,44,11,dark); L([[x+12,y+50],[x+12,y+74],[x+54,y+74],[x+54,y+50]], acc, 1.5, [4,2]); O(x+33,y+44,3,acc); }
        const fancy = id === 'pants_cargo', shoe = fancy ? '#18181b' : '#f1f5f9'; R(x,y+h-30,w,6,dark); R(x,y+h-24,w,24,shoe); R(x,y+h-7,w,7,fancy ? acc : '#94a3b8'); R(x,y+h-9,w,2,'#1f2937');
        if (k === 'front') { R(x+18,y+h-24,28,15,fancy ? '#3f3f46' : '#e2e8f0'); [21,16,11].forEach(j => L([[x+22,y+h-j],[x+42,y+h-j]], '#334155', 2)); } else L([[x+4,y+h-18],[x+w-10,y+h-12]], fancy ? acc : '#dc2626', 4); });
        R(...l.down, '#334155'); });
    }
    g.restore();
  };
  bodyAtlas = function (kind, skin, shirt, pants) {
    const c = document.createElement('canvas'); c.width = TPL_W*2; c.height = TPL_H*2;
    const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const compose = () => { g.setTransform(2,0,0,2,0,0); g.fillStyle = skin; g.fillRect(0,0,TPL_W,TPL_H);
      if (kind === 'upper') { paintCloth(g, shirt, false, TPL_TORSO.concat(TPL_LIMBS), compose); paintCloth(g, pants, true, TPL_TORSO, compose); } else paintCloth(g, pants, true, TPL_LIMBS, compose);
      tex.needsUpdate = true; };
    compose(); return tex;
  };

  const oldBuild = buildAvatarInto;
  buildAvatarInto = function (root, a, showName = true) {
    const eq = a.equipped || {}, find = id => (a.items && a.items[id]) || CATALOG.find(x => x.id === id);
    const plain = id => { const it = find(id); return it && !it.model && !MANIFEST.models[id] ? it : null; };
    const hat = HATS[eq.acc] && plain(eq.acc) ? eq.acc : null, hr = plain(eq.hair), back = [eq.acc_back, eq.acc].includes('acc_cape') && plain('acc_cape');
    const strip = Object.assign({}, eq);
    if (hat) strip.acc = null; if (hr) strip.hair = null;
    if (back) { if (strip.acc === 'acc_cape') strip.acc = null; if (strip.acc_back === 'acc_cape') strip.acc_back = null; }
    oldBuild(root, Object.assign({}, a, { equipped:strip }), showName);
    if (hr) hair(root, hr);
    if (hat) HATS[hat](root);
    if (back) cape(root);
  };
  renderGreetingAvatar(); buildAvatarInto(localAvatar, state, true); buildAvatarInto(prevAvatar, state, false);
})();
