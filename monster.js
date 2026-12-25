// Owner-only "Monster" mode: @ to transform, grab nearby players, shift+grab to ban instead of kick.
// Placeholder look/animation below (dark, thorned, red-glowing humanoid) until a real model + animation are supplied.
(() => {
  const outlineMat = new THREE.MeshBasicMaterial({ color:0xff1a1a, side:THREE.BackSide });
  // unlit and pure black, so it reads as solid black under any lighting or the red/black strobe
  const bodyMat = new THREE.MeshBasicMaterial({ color:0x000000 });
  const eyeMat = new THREE.MeshBasicMaterial({ color:0xff2a2a });
  function makeMonsterLook() {
    const g = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3, 1.2), bodyMat); torso.position.y = 3.5; g.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), bodyMat); head.position.y = 5.6; g.add(head);
    [-0.35, 0.35].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), eyeMat); e.position.set(x, 5.65, 0.72); g.add(e); });
    for (let i = 0; i < 7; i++) {   // thorn-like "flower" spikes standing in for the real model
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 5), bodyMat);
      s.position.set((Math.random() - 0.5) * 1.8, 3.2 + Math.random() * 2.6, (Math.random() - 0.5) * 1.1);
      s.rotation.set(Math.random(), Math.random(), Math.random()); g.add(s);
    }
    [[-0.7, 0], [0.7, 0]].forEach(([x]) => { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.4, 0.5), bodyMat); arm.position.set(x * 2, 3.6, 0); g.add(arm); });
    [[-0.5, 0], [0.5, 0]].forEach(([x]) => { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2, 0.6), bodyMat); leg.position.set(x, 1, 0); g.add(leg); });
    const outline = new THREE.Group();
    g.children.slice().forEach(m => { const o = new THREE.Mesh(m.geometry, outlineMat); o.position.copy(m.position); o.rotation.copy(m.rotation); o.scale.setScalar(1.08); outline.add(o); });
    g.add(outline);
    return g;
  }
  const monsters = new Map();   // peer id ('me' for self) -> { group, t }
  function setMonster(id, root, on) {
    if (on && !monsters.has(id)) { const look = makeMonsterLook(); root.add(look); monsters.set(id, { look, t:0 }); root.visible !== false && (look.visible = true); }
    else if (!on && monsters.has(id)) { root.remove(monsters.get(id).look); monsters.delete(id); }
  }

  const origPayload = myPayload;
  myPayload = () => Object.assign(origPayload(), { mon:state.monster ? 1 : 0 });

  const origHandle = handlePeerData;
  handlePeerData = (id, d) => {
    origHandle(id, d);
    if (d && d.type === 'state') { const rp = remotePlayers.get(id); if (rp) setMonster(id, rp.root, !!d.mon); }
    else if (d && d.type === 'grabbed' && d.on) playSplit(d.target === peer.id ? localAvatar : (remotePlayers.get(d.target) || {}).root);
  };

  function anyMonsterActive() { return state.monster || [...monsters.keys()].some(k => k !== 'me'); }
  setInterval(() => {
    if (!anyMonsterActive()) { if (scene.userData.strobe) { scene.userData.strobe = false; const gm = GAMES.find(x => x.id === state.activeGame); setSky(THEMES[gm && gm.custom ? gm.theme : state.activeGame] || THEMES.obby); } return; }
    scene.userData.strobe = true;
    const red = Math.floor(performance.now() / 250) % 2 === 0;
    scene.background = new THREE.Color(red ? 0x1a0000 : 0x000000);
    scene.fog.color.setHex(red ? 0x330000 : 0x000000);
  }, 60);

  function nearestPlayer(range) {
    let best = null, bd = range * range;
    serverPlayers().forEach(([id, rp]) => { const d = rp.root.position.distanceToSquared(player.pos); if (d < bd) { bd = d; best = [id, rp]; } });
    return best;
  }
  function playSplit(root) {
    if (!root) return;
    const top = new THREE.Group(), bot = new THREE.Group();
    root.children.slice().forEach(m => { (m.position.y > 2.8 ? top : bot).add(m); });
    root.add(top, bot);
    const dur = 650, t0 = performance.now();
    (function step() {
      const k = Math.min(1, (performance.now() - t0) / dur);
      top.position.y = k * 4; top.rotation.z = k * 1.2; top.position.x = k * 1.5;
      bot.position.y = -k * 1.5; bot.rotation.z = -k * 0.9; bot.position.x = -k * 1.5;
      const op = 1 - k; [top, bot].forEach(g => g.traverse(n => { if (n.material) { n.material = n.material.clone(); n.material.transparent = true; n.material.opacity = op; } }));
      if (k < 1) requestAnimationFrame(step); else root.visible = false;
    })();
  }

  async function doGrab(shiftHeld) {
    if (!isOwner() || !state.monster) return;
    const found = nearestPlayer(6);
    if (!found) { toast('Nobody close enough to grab.'); return; }
    const [id, rp] = found;
    connections.forEach(c => { if (c.open) c.send({ type:'grabbed', target:id, on:true }); });
    playSplit(rp.root);
    setTimeout(async () => {
      const c = connections.get(id);
      if (shiftHeld) { const r = await applyWebBan(rp.name, id, rp.atok); toast(r ? 'Banned ' + r.name + ' from the website.' : 'Could not website-ban (guest / no account).'); }
      else { if (c && c.open) { c.send({ type:'kick' }); setTimeout(() => c.close(), 300); } toast('Kicked ' + rp.name + '.'); }
    }, 650);
  }

  addEventListener('keydown', e => {
    if (!state.activeGame || document.activeElement === $('chat-inp')) return;
    if (e.key === '@') { if (!isOwner()) return; state.monster = !state.monster; setMonster('me', localAvatar, state.monster); toast(state.monster ? '👹 Transformed' : 'Back to normal'); }
    else if (e.code === 'KeyG' && state.monster) doGrab(e.shiftKey || keys.ShiftLeft || keys.ShiftRight);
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
