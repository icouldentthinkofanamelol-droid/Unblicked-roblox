// Floating chat bubbles above players' heads, like Roblox.
(() => {
  function makeBubble(text) {
    const pad = 14, font = '22px system-ui,Segoe UI,Arial', maxW = 340;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    g.font = font;
    const words = String(text).split(' '), lines = []; let line = '';
    words.forEach(w => { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW - pad * 2 && line) { lines.push(line); line = w; } else line = t; });
    lines.push(line);
    const lh = 26, w = Math.min(maxW, Math.max(...lines.map(l => g.measureText(l).width)) + pad * 2), h = lines.length * lh + pad * 2;
    c.width = w * 2; c.height = h * 2; g.scale(2, 2); g.font = font;
    g.fillStyle = 'rgba(20,20,22,0.92)'; g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 1.5;
    const r = 12; g.beginPath(); g.roundRect ? g.roundRect(0, 0, w, h, r) : g.rect(0, 0, w, h); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, pad, pad + lh * i + lh / 2));
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:tex, depthTest:false, transparent:true }));
    sp.scale.set(w / 40, h / 40, 1); sp.renderOrder = 998; sp.raycast = () => {};
    return sp;
  }
  window.showChatBubble = (root, text) => {
    if (!root || !text) return;
    const old = root.userData.bubble;
    if (old) { clearTimeout(old.timer); root.remove(old.sprite); }
    const sprite = makeBubble(text); sprite.position.set(0, 6.3, 0); root.add(sprite);
    root.userData.bubble = { sprite, timer:setTimeout(() => { root.remove(sprite); root.userData.bubble = null; }, 4500) };
  };

  const origHandle2 = handlePeerData;
  handlePeerData = (id, d) => {
    origHandle2(id, d);
    if (d && d.type === 'chat') { const rp = remotePlayers.get(id); if (rp) showChatBubble(rp.root, String(d.text || '').slice(0, 200)); }
  };
  const origSendChat = sendChat;
  sendChat = () => { const t = $('chat-inp').value.trim(); origSendChat(); if (t) showChatBubble(localAvatar, t.slice(0, 200)); };
})();
