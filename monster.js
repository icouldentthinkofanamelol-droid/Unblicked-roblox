// Owner-only "Monster" mode: @ to transform, G to grab, Shift+G to grab and website-ban. Needs flowers-model.js.
(() => {
  const M = window.FLOWERS_MODEL || { pos:'', idx:'', icount:0 }, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
  const pos = new Float32Array(bytes(M.pos)), ib = bytes(M.idx);
  const idx = ib.byteLength === M.icount * 4 ? new Uint32Array(ib) : new Uint16Array(ib);
  const tris = [[], [], []];   // body, left arm, right arm
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]];
    const x = t.reduce((s, v) => s + pos[v * 3], 0) / 3, y = t.reduce((s, v) => s + pos[v * 3 + 1], 0) / 3;
    tris[y > 1.4 && x < -0.75 ? 1 : y > 1.4 && x > 0.75 ? 2 : 0].push(...t);
  }
  const black = new THREE.MeshBasicMaterial({ color:0x000000, side:THREE.DoubleSide });
  const red = new THREE.MeshBasicMaterial({ color:0xff1a1a, side:THREE.BackSide });
  const eye = new THREE.MeshBasicMaterial({ color:0xff2a2a });
  const geos = tris.map(t => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(t); g.computeVertexNormals();
    const o = g.clone(), p = o.attributes.position, n = o.attributes.normal;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * .05, p.getY(i) + n.getY(i) * .05, p.getZ(i) + n.getZ(i) * .05);
    return [g, o];
  });
  const part = (i, parent) => geos[i].forEach((g, k) => { const m = new THREE.Mesh(g, k ? red : black); m.frustumCulled = false; m.raycast = () => {}; parent.add(m); return m; });
  function build() {
    const look = new THREE.Group(), body = new THREE.Group(); look.add(body);
    body.rotation.y = Math.PI;   // avatars face -z. Remove this line if the model looks backwards.
    part(0, body);
    [-.13, .13].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 8), eye); e.position.set(x, 5.95, .38); body.add(e); });
    const arms = [-1, 1].map((s, i) => {
      const pivot = new THREE.Group(), inner = new THREE.Group(); pivot.position.set(s * .75, 5.1, 0); inner.position.set(-s * .75, -5.1, 0);
      pivot.add(inner); body.add(pivot); part(i + 1, inner);
      return { pivot, s, rest:V(s * 3.1, -3.2, 0).normalize() };
    });
    const made = { look, body, arms, rig:null };
    if (THREE.GLTFLoader) new THREE.GLTFLoader().load('scene.gltf', g => useRig(made, g), undefined, () => console.warn('Rig not loaded, using the static model.'));
    return made;
  }
  // swaps the static mesh for the skinned model and plays its idle clip
  function useRig(m, gltf) {
    const model = gltf.scene, holder = new THREE.Group(); holder.add(model);
    const mixer = new THREE.AnimationMixer(model), clip = gltf.animations.find(a => /idle/i.test(a.name));
    if (clip) { mixer.clipAction(clip).play(); mixer.update(0); }
    holder.updateMatrixWorld(true);
    const meshes = [], bones = {};
    model.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); if (o.isBone) bones[o.name.replace(/\./g, '')] = o; });
    const bone = re => bones[Object.keys(bones).find(k => re.test(k))];
    const box = new THREE.Box3(), v = V(0, 0, 0);
    meshes.forEach(o => { o.skeleton.update(); for (let i = 0; i < o.geometry.attributes.position.count; i++) { o.boneTransform(i, v); box.expandByPoint(v.applyMatrix4(o.matrixWorld)); } });
    const foot = bone(/^DEF-footL_/), toe = bone(/^DEF-toeL_/), head = bone(/^DEF-spine006_/);
    const k = 6.5 / (box.max.y - box.min.y), mid = box.getCenter(V(0, 0, 0));
    model.position.sub(V(mid.x, box.min.y, mid.z));
    const flip = foot && toe && toe.getWorldPosition(V(0, 0, 0)).z > foot.getWorldPosition(V(0, 0, 0)).z;
    holder.scale.setScalar(k); holder.rotation.y = flip ? Math.PI : 0;
    meshes.forEach(o => {
      o.material = new THREE.MeshBasicMaterial({ color:0x000000, skinning:true, side:THREE.DoubleSide });
      const rim = new THREE.MeshBasicMaterial({ color:0xff1a1a, skinning:true, side:THREE.BackSide });
      o.geometry.computeBoundingBox();   // outline thickness, converted into the mesh's own units
      const own = o.geometry.boundingBox.getSize(V(0, 0, 0)), world = box.getSize(V(0, 0, 0)).multiplyScalar(k);
      const off = (.05 * Math.max(own.x, own.y, own.z) / Math.max(world.x, world.y, world.z)).toFixed(6);
      rim.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * float(' + off + ');'); };
      const copy = new THREE.SkinnedMesh(o.geometry, rim); copy.position.copy(o.position); copy.quaternion.copy(o.quaternion); copy.scale.copy(o.scale);
      o.parent.add(copy); copy.bind(o.skeleton, o.bindMatrix);
      [o, copy].forEach(x => { x.frustumCulled = false; x.raycast = () => {}; });
    });
    while (m.body.children.length) m.body.remove(m.body.children[0]);
    m.body.rotation.y = 0; m.body.add(holder); m.arms = [];
    if (head) {   // eyes follow the head bone
      m.look.updateMatrixWorld(true);
      [-.13, .13].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 8), eye); m.body.add(e); e.position.set(x, 5.95, -.38); e.updateMatrixWorld(true); head.attach(e); });
    }
    const limbs = ['L', 'R'].map(s => ({ upper:bone(new RegExp('^DEF-upper_arm' + s + '_')), hand:bone(new RegExp('^DEF-hand' + s + '_')) })).filter(a => a.upper && a.hand);
    const legs = ['L', 'R'].map(s => ({ thigh:bone(new RegExp('^DEF-thigh' + s + '_')), shin:bone(new RegExp('^DEF-shin' + s + '_')) })).filter(l => l.thigh && l.shin);
    const moved = [...limbs.map(a => a.upper), ...legs.flatMap(l => [l.thigh, l.shin])].map(b => ({ b, base:b.quaternion.clone() }));
    m.rig = { mixer, limbs, legs, moved, idle:clip ? mixer.clipAction(clip) : null, step:0 };
  }
  // idle only while standing still, a walk cycle while moving, and the grab pose on top
  function poseRig(m, dt, reach, pull) {
    const r = m.rig, { mixer, limbs, legs, moved } = r, walk = ease(m.walk);
    moved.forEach(x => x.b.quaternion.copy(x.base));
    if (r.idle) r.idle.setEffectiveWeight(1 - walk);
    mixer.update(dt);
    moved.forEach(x => x.base.copy(x.b.quaternion));
    if (!reach && walk < .01) return;
    m.root.updateMatrixWorld(true);
    const rq = m.root.getWorldQuaternion(new THREE.Quaternion()), right = V(1, 0, 0).applyQuaternion(rq);
    r.step = walk < .01 ? 0 : r.step + dt * 8;
    const swing = (b, angle) => {   // rotate a bone around the monster's left-right axis
      m.root.updateMatrixWorld(true);
      const world = new THREE.Quaternion().setFromAxisAngle(right, angle).multiply(b.getWorldQuaternion(new THREE.Quaternion()));
      b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    };
    legs.forEach((l, i) => {
      const at = r.step + i * Math.PI;
      swing(l.thigh, Math.sin(at) * .55 * walk);
      swing(l.shin, -Math.max(0, Math.cos(at)) * .8 * walk);
    });
    limbs.forEach((a, i) => swing(a.upper, -Math.sin(r.step + i * Math.PI) * .35 * walk * (1 - reach)));
    if (!reach) return;
    m.root.updateMatrixWorld(true);
    limbs.forEach(a => {
      const from = a.upper.getWorldPosition(V(0, 0, 0)), cur = a.hand.getWorldPosition(V(0, 0, 0)).sub(from).normalize();
      const s = cur.dot(right) < 0 ? -1 : 1;
      const goal = V(s * .1, -.3, -1).normalize().lerp(V(s, -.15, -.4).normalize(), pull).normalize().applyQuaternion(rq);
      const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(cur, goal), reach);
      const world = turn.multiply(a.upper.getWorldQuaternion(new THREE.Quaternion()));
      a.upper.quaternion.copy(a.upper.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
      a.upper.updateMatrixWorld(true);
    });
  }

  const monsters = new Map(), flying = [];
  const clamp = v => Math.max(0, Math.min(1, v)), ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
  const back = v => { v = clamp(v) - 1; return 1 + 2.7 * v * v * v + 1.7 * v * v; };
  const now = () => performance.now() / 1000;
  function setMonster(id, root, on) {
    let m = monsters.get(id);
    if (on && !m) { m = Object.assign(build(), { root, start:now(), end:0, last:root.position.clone(), walk:0, grab:null }); monsters.set(id, m); }
    else if (on && m.end) { m.end = 0; m.start = now(); }
    else if (!on && m && !m.end) m.end = now();
    if (m) m.root = root;
  }
  window.setMonster = setMonster;
  const showBody = (root, keep, visible) => root.children.forEach(c => { if (c !== keep && !c.isSprite) c.visible = visible; });

  function popArms(root) {
    const p = root.userData.parts; if (!p) return;
    root.updateMatrixWorld(true);
    [p.leftArm, p.rightArm].forEach((arm, i) => {
      const c = arm.clone(true); arm.getWorldPosition(c.position); arm.getWorldQuaternion(c.quaternion); scene.add(c); arm.visible = false;
      const side = V(i ? 1 : -1, 0, 0).applyQuaternion(root.quaternion);
      flying.push({ c, arm, vel:side.multiplyScalar(9).setY(6), t:now() });
    });
  }
  // the same sequence plays on every client
  function startGrab(key, victim) {
    const m = monsters.get(key);
    if (m && victim && !m.grab) m.grab = { victim, t:now(), from:victim.position.clone(), popped:false };
  }

  let prev = now();
  function update() {
    const t = now(), dt = Math.min(.05, t - prev) || .016; prev = t;
    monsters.forEach((m, id) => {
      const root = m.root;
      if (m.look.parent !== root) root.add(m.look);   // the avatar gets rebuilt when outfits change
      const grow = m.end ? 1 - ease((t - m.end) / .45) : back((t - m.start) / .8);
      if (m.end && grow <= 0) { root.remove(m.look); showBody(root, m.look, true); monsters.delete(id); return; }
      showBody(root, m.look, grow < .35); m.look.visible = true;
      m.look.scale.setScalar(Math.max(.01, grow));
      m.look.rotation.y = (1 - (m.end ? grow : ease((t - m.start) / .8))) * Math.PI * 2;
      const speed = Math.hypot(root.position.x - m.last.x, root.position.z - m.last.z) / dt; m.last.copy(root.position);
      m.walk += (clamp(speed / 8) - m.walk) * Math.min(1, dt * 8);
      m.body.position.y = (m.rig ? 0 : Math.sin(t * 2) * .05) + Math.abs(Math.sin(t * 9)) * .18 * m.walk;
      m.body.rotation.x = .12 * m.walk;

      const g = m.grab, a = g ? t - g.t : 0;
      const reach = g ? ease(a / .35) * (1 - ease((a - 1.6) / .5)) : 0, pull = g ? ease((a - 1.2) / .2) : 0;
      if (m.rig) poseRig(m, dt, reach, pull);
      m.arms.forEach(arm => {
        const idle = V(arm.rest.x, arm.rest.y, Math.sin(t * 9 + arm.s * Math.PI / 2) * .5 * m.walk + Math.sin(t * 1.7) * .04).normalize();
        const goal = V(arm.s * .1, -.3, 1).normalize().lerp(V(arm.s, -.15, .4).normalize(), pull).normalize();
        arm.pivot.quaternion.setFromUnitVectors(arm.rest, idle.lerp(goal, reach).normalize());
      });
      if (!g) return;
      const v = g.victim, yaw = root.rotation.y;
      const hold = V(root.position.x - Math.sin(yaw) * 3.4, root.position.y + 1, root.position.z - Math.cos(yaw) * 3.4);
      if (a < 2.2) {
        v.position.lerpVectors(g.from, hold, ease((a - .25) / .55)); v.rotation.y = yaw + Math.PI;
        if (v === localAvatar) { player.pos.copy(v.position); if (player.vel) player.vel.set(0, 0, 0); if ('vy' in player) player.vy = 0; }
      }
      if (a > 1.2 && !g.popped) { g.popped = true; popArms(v); }
      if (a > 2.2) m.grab = null;
    });
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i], age = t - f.t;
      f.vel.y -= 22 * dt; f.c.position.addScaledVector(f.vel, dt); f.c.rotation.x += 7 * dt; f.c.rotation.z += 5 * dt;
      f.c.scale.setScalar(1 - ease((age - .8) / .5));
      if (age > 1.3) { scene.remove(f.c); flying.splice(i, 1); setTimeout(() => f.arm.visible = true, 1500); }
    }
  }
  const draw = renderer.render.bind(renderer);
  renderer.render = (s, c) => { if (s === scene) update(); draw(s, c); };

  const origPayload = myPayload;
  myPayload = () => Object.assign(origPayload(), { mon:state.monster ? 1 : 0 });
  const origHandle = handlePeerData;
  handlePeerData = (id, d) => {
    origHandle(id, d);
    if (d && d.type === 'state') { const rp = remotePlayers.get(id); if (rp) setMonster(id, rp.root, !!d.mon); }
    else if (d && d.type === 'grabbed' && ownerPeers.has(id)) startGrab(id, peer && d.target === peer.id ? localAvatar : (remotePlayers.get(d.target) || {}).root);
  };

  let saved = null;
  setInterval(() => {
    if (!state.monster && ![...monsters.keys()].some(k => k !== 'me')) {
      if (saved) { scene.background = saved.bg; scene.fog.color.copy(saved.fog); saved = null; }
      return;
    }
    if (!saved) saved = { bg:scene.background, fog:scene.fog.color.clone() };
    const lit = Math.floor(performance.now() / 500) % 2 === 0;
    scene.background = new THREE.Color(lit ? 0x1a0000 : 0x000000); scene.fog.color.setHex(lit ? 0x330000 : 0x000000);
  }, 100);

  function doGrab(ban) {
    const mine = monsters.get('me');
    if (!isOwner() || !state.monster || !mine || mine.grab) return;
    let found = null, best = 49;
    serverPlayers().forEach(([id, rp]) => { const d = rp.root.position.distanceToSquared(player.pos); if (!rp.own && d < best) { best = d; found = [id, rp]; } });
    if (!found) { toast('Nobody close enough to grab.'); return; }
    const [id, rp] = found, name = rp.name, tok = rp.atok;
    connections.forEach(c => { if (c.open) c.send({ type:'grabbed', target:id }); });
    startGrab('me', rp.root);
    setTimeout(async () => {
      if (!ban) { ownerSend('kick', id); toast('Kicked ' + name + '.'); return; }
      const r = await applyWebBan(name, id, tok); if (r) toast('Website-banned ' + r.name + '.');
    }, 2200);
  }

  addEventListener('keydown', e => {
    if (!state.activeGame || e.repeat || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === '@') { if (!isOwner()) return; state.monster = !state.monster; setMonster('me', localAvatar, state.monster); toast(state.monster ? '👹 Transformed' : 'Back to normal'); }
    else if (e.code === 'KeyG' && state.monster) doGrab(e.shiftKey);
  });

  window.ownerGiveGear = (id, gear) => { const c = connections.get(id); if (c && c.open) c.send({ type:'gear', gear }); };
  const GEAR = { speed:{ label:'Speed Coil', ms:8000 }, jet:{ label:'Jetpack', ms:8000 }, bubble:{ label:'No-clip Bubble', ms:8000 } };
  const origHandleOcmd = handleOcmd;
  handleOcmd = (from, d) => {
    if (d && d.type === 'gear' && ownerPeers.has(from) && GEAR[d.gear]) {
      const g = GEAR[d.gear], until = performance.now() + g.ms;
      if (d.gear === 'speed') { const old = player.speedMul || 1; player.speedMul = old * 2.2; setTimeout(() => player.speedMul = old, g.ms); }
      if (d.gear === 'jet') { const old = player.fly; player.fly = true; setTimeout(() => player.fly = old, g.ms); }
      if (d.gear === 'bubble') { const old = player.noclip; player.noclip = true; setTimeout(() => player.noclip = old, g.ms); }
      toast('🎁 Given ' + g.label + '!');
    } else origHandleOcmd(from, d);
  };

  window.ownerHighlight = new Set();
  window.toggleHighlight = id => { window.ownerHighlight.has(id) ? window.ownerHighlight.delete(id) : window.ownerHighlight.add(id); };
  setInterval(() => {
    remotePlayers.forEach((rp, id) => {
      const on = window.ownerHighlight.has(id);
      if (on && !rp.hiMesh) { rp.hiMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 8), new THREE.MeshBasicMaterial({ color:0xffd23f, wireframe:true, depthTest:false })); rp.hiMesh.renderOrder = 999; rp.root.add(rp.hiMesh); }
      if (!on && rp.hiMesh) { rp.root.remove(rp.hiMesh); rp.hiMesh = null; }
      if (rp.hiMesh) { rp.hiMesh.position.y = 3.5; rp.hiMesh.scale.setScalar(1 + 0.08 * Math.sin(performance.now() / 200)); }
    });
  }, 50);
})();
