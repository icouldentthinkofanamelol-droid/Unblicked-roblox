// Owner shield badge: above the head in-game, on the leaderboard, and on the friends list/profile.
// Shown only once the server (or, in-room, the owner-token check) has confirmed the account is an owner.
(() => {
  const TEX = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.font = '96px system-ui,Segoe UI,Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🛡️', 64, 70);
    return new THREE.CanvasTexture(c);
  })();
  function addShield(root) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:TEX, transparent:true, depthTest:false }));
    sp.scale.set(.9, .9, 1); sp.position.set(-1.7, 6.5, 0); sp.renderOrder = 11; sp.visible = false;
    root.add(sp); root.userData.shield = sp; return sp;
  }
  const baseBuild = buildAvatarInto;
  buildAvatarInto = (root, a, showName) => { baseBuild(root, a, showName); if (showName !== false) addShield(root); };

  if (typeof state.showOwnerBadge !== 'boolean') state.showOwnerBadge = true;
  setInterval(() => {
    if (localAvatar.userData.shield) localAvatar.userData.shield.visible = isOwner() && state.showOwnerBadge;
    remotePlayers.forEach(rp => { if (rp.root.userData.shield) rp.root.userData.shield.visible = !!rp.own; });
  }, 500);

  // leaderboard: prepend the shield to confirmed-owner rows
  const baseLB = renderLB;
  renderLB = () => {
    baseLB();
    const lb = $('lb'); if (!lb) return;
    const rows = [...lb.querySelectorAll('.lr')], names = [state.name, ...[...remotePlayers.values()].filter(rp => rp.game === (GAMES.find(x => x.id === state.activeGame) || {}).id).map(rp => rp.name)];
    const ownerAt = [isOwner() && state.showOwnerBadge, ...[...remotePlayers.values()].filter(rp => rp.game === (GAMES.find(x => x.id === state.activeGame) || {}).id).map(rp => !!rp.own)];
    rows.forEach((row, i) => { const s = row.querySelector('span'); if (s && ownerAt[i] && !s.textContent.startsWith('🛡️')) s.textContent = '🛡️ ' + s.textContent; });
  };

  // Settings: owner-only toggle, also tells the server whether to show the badge on profiles/friends
  const basePause = renderPause;
  renderPause = () => {
    basePause(); if (pTab !== 'settings' || !isOwner()) return;
    const row = document.createElement('div'); row.className = 'srow';
    row.innerHTML = '<span>Owner badge (shield above your head, leaderboard, friends list)</span>';
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = state.showOwnerBadge ? 'On' : 'Off';
    b.onclick = () => { state.showOwnerBadge = !state.showOwnerBadge; b.textContent = state.showOwnerBadge ? 'On' : 'Off'; saveState(); apiPost('/api/owner-badge', { show:state.showOwnerBadge }).catch(() => {}); };
    row.append(b); $('p-body').append(row);
  };
})();
