// Opt-in voice chat. Off by default: no microphone and no incoming audio until the player connects.
(() => {
  let mic = null, muted = false, joining = false, note = '';
  let iceServers = null;
  const pcs = new Map(), accounts = new Map(), allowed = new Map(), silenced = new Set();
  const tell = (id, msg) => { const c = connections.get(id); if (c && c.open) c.send(msg); };
  const badge = document.createElement('div');
  badge.style.cssText = 'display:none;position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:9000;background:#000a;color:#fff;border-radius:20px;padding:4px 12px;font:700 12px system-ui;pointer-events:none';
  document.body.append(badge);
  const drop = id => { const v = pcs.get(id); if (!v) return; pcs.delete(id); v.pc.close(); v.audio.srcObject = null; };
  function disconnect() {
    if (mic) { mic.getTracks().forEach(t => t.stop()); connections.forEach((c, id) => tell(id, { type:'vc-off' })); }
    mic = null; muted = false; [...pcs.keys()].forEach(drop); allowed.clear(); badge.style.display = 'none';
  }
  async function connect() {
    if (GUEST) { note = 'Sign up to use voice chat.'; return; }
    if (!navigator.mediaDevices || !window.RTCPeerConnection) { note = 'Voice chat is not supported here (it needs https).'; return; }
    joining = true; note = 'Connecting...'; repaint();
    const turn = await api('/api/turn');   // no relay means no voice, never a direct connection
    if (!turn.ok) { joining = false; note = turn.error || 'Voice chat is not available.'; repaint(); return; }
    iceServers = turn.iceServers; note = 'Waiting for microphone permission...'; repaint();
    try { mic = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true } }); note = ''; }
    catch (_) { note = 'Microphone permission was not given.'; }
    joining = false; if (mic && !state.activeGame) disconnect(); repaint();
  }
  // nobody who is blocked (either way) gets connected
  async function canTalk(id) {
    const aid = accounts.get(id); if (!aid) return false;
    if (!allowed.has(id)) { const r = await api('/api/profile?id=' + encodeURIComponent(aid)); allowed.set(id, !!r.ok && !r.blocked); }
    return allowed.get(id);
  }
  function make(id) {
    const pc = new RTCPeerConnection({ iceServers, iceTransportPolicy:'relay' }), audio = new Audio();
    audio.autoplay = true; audio.muted = silenced.has(id); mic.getTracks().forEach(t => pc.addTrack(t, mic));
    pc.ontrack = e => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') drop(id); };
    pcs.set(id, { pc, audio }); return pc;
  }
  async function sendSdp(id, pc, type, desc) {
    await pc.setLocalDescription(desc);
    await new Promise(done => { if (pc.iceGatheringState === 'complete') return done(); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && done(); setTimeout(done, 2500); });
    if (pcs.has(id)) tell(id, { type, sdp:pc.localDescription.sdp });
  }
  async function signal(id, d) {
    if (d.type === 'vc-off') return drop(id);
    if (!mic || !await canTalk(id) || !mic) return;   // not connected: ignore everything
    try {
      if (d.type === 'vc-on' && !pcs.has(id) && peer.id < id) { const pc = make(id); await sendSdp(id, pc, 'vc-offer', await pc.createOffer()); }
      if (d.type === 'vc-offer') { drop(id); const pc = make(id); await pc.setRemoteDescription({ type:'offer', sdp:d.sdp }); await sendSdp(id, pc, 'vc-answer', await pc.createAnswer()); }
      if (d.type === 'vc-answer' && pcs.has(id)) await pcs.get(id).pc.setRemoteDescription({ type:'answer', sdp:d.sdp });
    } catch (_) { drop(id); }
  }
  const basePeer = handlePeerData;
  handlePeerData = (id, d) => {
    basePeer(id, d);
    if (d && d.type === 'state' && d.aid) accounts.set(id, String(d.aid));
    else if (d && /^vc-(on|off|offer|answer)$/.test(d.type)) signal(id, d);
  };
  setInterval(() => {
    if (!mic) return;
    if (!state.activeGame) return disconnect();
    [...pcs.keys()].forEach(id => { if (!connections.has(id)) drop(id); });
    connections.forEach((c, id) => { if (!pcs.has(id)) tell(id, { type:'vc-on' }); });
    badge.style.display = ''; badge.textContent = (muted ? '🔇 Muted' : '🎙 Mic on') + ' · ' + pcs.size + ' in voice';
  }, 3000);

  function repaint() { if (paused && pTab === 'settings') renderPause(); }
  const row = (label, text, fn) => { const r = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button'); r.className = 'srow'; s.textContent = label; b.className = 'btn'; b.textContent = text; b.onclick = fn; r.append(s, b); $('p-body').append(r); };
  const basePause = renderPause;
  renderPause = () => {
    basePause(); if (pTab !== 'settings') return;
    row('Voice chat' + (note ? ' · ' + note : ''), mic ? 'Disconnect' : joining ? '...' : 'Connect', () => { if (mic) { disconnect(); repaint(); } else if (!joining) connect(); });
    if (!mic) return;
    row('Your microphone', muted ? 'Unmute' : 'Mute', () => { muted = !muted; mic.getAudioTracks().forEach(t => t.enabled = !muted); repaint(); });
    serverPlayers().filter(([id]) => pcs.has(id)).forEach(([id, rp]) => row(rp.name, silenced.has(id) ? 'Unmute' : 'Mute', () => { silenced.has(id) ? silenced.delete(id) : silenced.add(id); pcs.get(id).audio.muted = silenced.has(id); repaint(); }));
  };
})();
