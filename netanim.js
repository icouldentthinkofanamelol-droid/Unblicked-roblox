// Smooth movement and walk / jump animations for other players.
(() => {
  const basePeer = handlePeerData;
  handlePeerData = (id, d) => {
    basePeer(id, d);
    const rp = d && d.type === 'state' && remotePlayers.get(id); if (!rp || !Array.isArray(d.pos) || !d.pos.every(Number.isFinite)) return;
    const t = performance.now(), buf = rp.buf ||= [], last = buf[buf.length - 1];
    if (last) rp.gap = (rp.gap || 80) * .9 + Math.min(600, t - last.t) * .1;
    buf.push({ t, p:new THREE.Vector3(...d.pos), yaw:Number(d.yaw) || 0 }); if (buf.length > 30) buf.shift();
  };
  const next = new THREE.Vector3();
  window.moveRemote = (rp, dt) => {
    const buf = rp.buf; if (!buf || !buf.length || dt <= 0) return;
    const t = performance.now() - Math.min(600, Math.max(100, (rp.gap || 80) * 1.6));   // play slightly in the past
    while (buf.length > 2 && buf[1].t <= t) buf.shift();
    const a = buf[0], b = buf[1] || a, k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
    if (a.p.distanceTo(b.p) > 15) next.copy(b.p); else next.lerpVectors(a.p, b.p, k);   // teleports and respawns jump straight there
    const pos = rp.root.position, step = Math.hypot(next.x - pos.x, next.z - pos.z), vy = (next.y - pos.y) / dt, speed = step < 8 ? step / dt : 0;
    pos.copy(next);
    rp.root.rotation.y += angDiff(rp.root.rotation.y, a.yaw + angDiff(a.yaw, b.yaw) * k) * Math.min(1, 20 * dt);
    const p = rp.root.userData.parts; if (!p) return;
    rp.vy = (rp.vy || 0) * .7 + vy * .3; rp.speed = (rp.speed || 0) * .7 + speed * .3;
    const ease = (limb, to) => limb.rotation.x += (to - limb.rotation.x) * Math.min(1, 18 * dt);
    let arm = 0, arm2 = 0, leg = 0;
    if (Math.abs(rp.vy) > 4) arm = arm2 = -.8;
    else if (rp.speed > 1) { rp.cycle = (rp.cycle || 0) + dt * 11; arm = Math.sin(rp.cycle) * .65; arm2 = leg = -arm; }
    ease(p.leftArm, arm); ease(p.rightArm, arm2); ease(p.leftLeg, leg); ease(p.rightLeg, -leg);
  };
})();
