// Opt-in voice chat. Off by default: no microphone and no incoming audio until the player connects.
(() => {
  let mic = null, muted = false, joining = false, note = '';
  // Rolling ~24s voice evidence buffers. Only ever recorded while connected and unmuted (own mic),
  // or while hearing someone else's audio. Kept in memory on this device only, never uploaded
  // automatically -- only if this player chooses to attach a clip when filing a report.
  const CLIP_MS = 24000, recorders = new Map();   // id ('me' or a peer id) -> { rec, chunks:[{blob,at}] }
  function startClip(id, stream) {
    if (recorders.has(id) || !window.MediaRecorder || !stream.getAudioTracks().length) return;
    let rec; try { rec = new MediaRecorder(stream, { mimeType:'audio/webm' }); } catch (_) { return; }
    const entry = { rec, chunks:[] }; recorders.set(id, entry);
    rec.ondataavailable = e => { if (!e.data.size) return; const at = Date.now(); entry.chunks.push({ blob:e.data, at }); entry.chunks = entry.chunks.filter(c => at - c.at < CLIP_MS); };
    rec.start(1000);
  }
  function stopClip(id) { const e = recorders.get(id); if (!e) return; try { e.rec.stop(); } catch (_) {} recorders.delete(id); }
  window.vcAvailable = id => recorders.has(id) && recorders.get(id).chunks.length > 0;
  window.vcClip = id => { const e = recorders.get(id); return e && e.chunks.length ? new Blob(e.chunks.map(c => c.blob), { type:'audio/webm' }) : null; };
  let iceServers = null;
  const pcs = new Map(), accounts = new Map(), allowed = new Map(), silenced = new Set();
  const tell = (id, msg) => { const c = connections.get(id); if (c && c.open) c.send(msg); };
  const badge = document.createElement('div');
  badge.style.cssText = 'display:none;position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:9000;background:#000a;color:#fff;border-radius:20px;padding:4px 12px;font:700 12px system-ui;pointer-events:none';
  document.body.append(badge);
  const drop = id => { const v = pcs.get(id); if (!v) return; pcs.delete(id); v.pc.close(); v.audio.srcObject = null; stopClip(id); };
  function disconnect() {
    if (mic) { mic.getTracks().forEach(t => t.stop()); connections.forEach((c, id) => tell(id, { type:'vc-off' })); }
    mic = null; muted = false; [...pcs.keys()].forEach(drop); allowed.clear(); badge.style.display = 'none';
    [...recorders.keys()].forEach(stopClip);
  }
  async function connect() {
    if (GUEST) { note = 'Sign up to use voice chat.'; return; }
    [...recorders.keys()].forEach(stopClip);
    if (!navigator.mediaDevices || !window.RTCPeerConnection) { note = 'Voice chat is not supported here (it needs https).'; return; }
    joining = true; note = 'Connecting...'; repaint();
    const turn = await api('/api/turn');   // no relay means no voice, never a direct connection
    if (!turn.ok) { joining = false; note = turn.error || 'Voice chat is not available.'; repaint(); return; }
    iceServers = turn.iceServers; note = 'Waiting for microphone permission...'; repaint();
    try { mic = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true } }); note = ''; startClip('me', mic); }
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
    pc.ontrack = e => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); startClip(id, e.streams[0]); };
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
    row('Your microphone', muted ? 'Unmute' : 'Mute', () => {
      muted = !muted; mic.getAudioTracks().forEach(t => t.enabled = !muted);
      if (muted) stopClip('me'); else startClip('me', mic);   // only ever recorded while unmuted
      repaint();
    });
    serverPlayers().filter(([id]) => pcs.has(id)).forEach(([id, rp]) => row(rp.name, silenced.has(id) ? 'Unmute' : 'Mute', () => { silenced.has(id) ? silenced.delete(id) : silenced.add(id); pcs.get(id).audio.muted = silenced.has(id); repaint(); }));
  };

  // ---- attach-to-report: voice evidence for the persisted, owner-reviewable report queue ----
  const basePause2 = renderPause;
  renderPause = () => {
    basePause2(); if (pTab !== 'report' || !$('r-who')) return;
    const evRow = document.createElement('div'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'r-vc';
    evRow.style.cssText = 'margin:8px 0;font-size:13px'; const label = document.createElement('label'); label.append(cb, ' Attach the last ~24s of their voice audio as evidence (sent to the site owner for review)');
    evRow.append(label);
    const refresh = () => { evRow.style.display = $('r-type').value === 'site' && window.vcAvailable($('r-who').value) ? '' : 'none'; };
    $('r-type').after(evRow); $('r-type').addEventListener('change', refresh); $('r-who').addEventListener('change', refresh); refresh();
    const go = $('r-go'), baseClick = go.onclick;
    go.onclick = () => {
      const id = $('r-who').value, attach = cb.checked && evRow.style.display !== 'none';
      baseClick();
      if (!attach) return;
      const clip = window.vcClip(id); if (!clip) return;
      const reader = new FileReader();
      reader.onload = () => apiPost('/api/report', { who:(remotePlayers.get(id) || {}).name || '?', why:'[Voice evidence] ' + $('r-why').value + ($('r-det').value ? ' - ' + $('r-det').value.slice(0, 150) : ''), audio:reader.result.split(',')[1] });
      reader.readAsDataURL(clip);
    };
  };
})();
