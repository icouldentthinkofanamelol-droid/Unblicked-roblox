// Homepage friends row, player search, profiles, block, report and chat.
(() => {
  const el = (tag, text, fn, css) => { const e = document.createElement(tag); e.textContent = text || ''; if (fn) e.onclick = fn; e.style.cssText = (tag === 'button' ? 'margin:3px;padding:8px 12px;border:0;border-radius:8px;background:#335fff;color:#fff;font-weight:700;cursor:pointer;' : '') + (css || ''); return e; };
  const row = el('div', '', null, 'display:flex;gap:12px;overflow-x:auto;padding:10px 0');
  const greet = document.querySelector('#home-screen .greet'); greet.after(el('b', 'Friends'), row);
  const shade = el('div', '', null, 'display:none;position:fixed;inset:0;z-index:9200;background:#000a;place-items:center'), box = el('div', '', null, 'width:min(440px,94vw);max-height:82vh;overflow:auto;background:#2b2d2f;color:#fff;border-radius:14px;padding:16px');
  shade.append(box); document.body.append(shade);
  let view = 0, chatTimer = null;
  const close = () => { shade.style.display = 'none'; view++; clearInterval(chatTimer); };
  shade.onclick = e => { if (e.target === shade) close(); };
  // the username box moves from the Avatar tab to My profile (kept hidden in the page when not shown)
  const nameBox = document.getElementById('rename-btn').closest('.row').parentElement, store = el('div', '', null, 'display:none');
  document.body.append(store); store.append(nameBox);
  const open = title => { store.append(nameBox); close(); shade.style.display = 'grid'; box.replaceChildren(el('button', '✕', close, 'float:right;background:#45484b'), el('h3', title, null, 'margin:4px 0 10px')); return view; };
  const call = async (path, body) => { const r = await (body ? apiPost(path, body) : api(path)); if (!r.ok) toast(esc(r.error || 'That did not work.')); return r; };
  const circle = (labelText, letter, fn, dot, owner) => {
    const c = el('div', letter, null, 'position:relative;width:64px;height:64px;border-radius:50%;background:#45484b;display:grid;place-items:center;font-size:28px;color:#fff;margin:auto;border:3px solid ' + (dot ? '#22c55e' : 'transparent'));
    if (owner) { const s = el('div', '🛡️', null, 'position:absolute;right:-2px;bottom:-2px;font-size:16px'); c.append(s); }
    const w = el('div', '', fn, 'flex:none;width:78px;text-align:center;cursor:pointer;font-size:12px;overflow:hidden;text-overflow:ellipsis'); w.append(c, el('div', labelText)); return w;
  };
  const label = p => (p.online ? '🟢 ' : '') + (p.owner ? '🛡️ ' : '') + p.name;
  const person = p => el('button', label(p), () => profile(p.id), 'display:block;width:100%;text-align:left;background:#393b3d');
  let data = { friends:[], requests:[] };
  async function refresh() {
    if (!ACCT) { data = { friends:[], requests:[] }; row.replaceChildren(circle('Add Friends', '+', () => toast('Log in to add friends.'))); return; }
    const r = await api('/api/friends'); if (r.ok) data = r;
    row.replaceChildren(circle(data.requests.length ? 'Requests (' + data.requests.length + ')' : 'Add Friends', '+', search),
      ...data.friends.map(f => {
        const w = circle(f.name, f.name[0].toUpperCase(), () => profile(f.id), f.online, f.owner);
        if (f.playing) w.append(el('button', 'Join', e => { e.stopPropagation(); join(f); }, 'background:#16a34a;padding:3px 12px;margin:2px 0;font-size:12px'));
        return w;
      }),
      circle('My profile', '☺', () => profile(ACCT.id), false, typeof isOwner === 'function' && isOwner()));
  }
  function search() {
    const id = open('Add friends'), q = el('input', '', null, 'width:94%;padding:9px;border-radius:8px;border:0'), out = el('div'); q.placeholder = 'Search any player (2+ letters)';
    let wait; q.oninput = () => { clearTimeout(wait); wait = setTimeout(async () => { const r = await call('/api/people?q=' + encodeURIComponent(q.value)); if (id === view && r.ok) out.replaceChildren(...(r.people.length ? r.people.map(person) : [el('p', 'No players found.')])); }, 300); };
    box.append(q, out, ...(data.requests.length ? [el('b', 'Friend requests'), ...data.requests.map(person)] : [])); q.focus();
  }
  async function profile(pid) {
    const id = open('Profile'), p = await call('/api/profile?id=' + encodeURIComponent(pid)); if (id !== view || !p.ok) return;
    box.append(el('h2', label(p), null, 'margin:0'), el('p', p.online ? '🟢 Online' : 'Offline'), el('b', 'Bio'), el('p', p.bio || 'No bio yet.', null, 'white-space:pre-wrap'), avatarPanel(p.avatar));
    if (p.self) {
      box.append(nameBox);
      const t = el('textarea', '', null, 'width:94%;height:60px'); t.value = p.bio; t.maxLength = 200;
      box.append(t, el('button', 'Save bio', async () => { if ((await call('/api/bio', { bio:t.value })).ok) profile(pid); })); return;
    }
    const act = (path, off) => async () => { if ((await call(path, { id:pid, off })).ok) { await refresh(); profile(pid); } };
    if (!p.blocked) box.append(p.friend ? el('button', 'Unfriend', act('/api/friend', true)) : p.sent ? el('button', 'Cancel request', act('/api/friend', true)) : el('button', p.incoming ? 'Accept request' : 'Add friend', act('/api/friend')));
    if (p.incoming) box.append(el('button', 'Decline', act('/api/friend', true), 'background:#45484b'));
    if (p.friend) box.append(el('button', 'Chat', () => chat(p)));
    box.append(el('button', p.blocked ? 'Unblock' : 'Block', act('/api/block', p.blocked), 'background:#d63a3a'),
      el('button', 'Report', async () => { const why = el('input', '', null, 'width:70%;padding:8px'); why.placeholder = 'What happened?'; const send = el('button', 'Send', async () => { if (why.value && (await call('/api/report', { who:p.name, why:why.value })).ok) { why.remove(); send.remove(); toast('Report sent.'); } }); box.append(why, send); }, 'background:#d63a3a'));
  }
  // 3D avatar you can spin any way, with a line and bubble for head, torso and legs
  let gl = null;
  const PARTS = [   // name, height on the body, bubble position (% of the panel), item slots
    ['Head', 4.8, 66, 3, [['hair', 'Hair'], ['acc', 'Accessory'], ['acc_head', 'Hat'], ['acc_neck', 'Neck']]],
    ['Torso', 3, 1, 22, [['shirt', 'Shirt'], ['acc_front', 'Front'], ['acc_back', 'Back'], ['acc_shoulder', 'Shoulder'], ['acc_waist', 'Waist']]],
    ['Legs', 1.1, 66, 66, [['pants', 'Pants']]]];
  function avatarPanel(av) {
    const panel = el('div', '', null, 'position:relative;height:360px;background:#1b1c1e;border-radius:12px;margin:10px 0;overflow:hidden;touch-action:none;cursor:grab');
    if (!gl) { gl = new THREE.WebGLRenderer({ antialias:true, alpha:true }); gl.setPixelRatio(Math.min(2, devicePixelRatio)); }
    const stage = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, .1, 100), pivot = new THREE.Group(), body = new THREE.Group();
    const sun = new THREE.DirectionalLight(0xffffff, .8); sun.position.set(-4, 8, -10);
    stage.add(new THREE.HemisphereLight(0xffffff, 0x445066, .9), sun, pivot); pivot.position.y = 2.8; body.position.y = -2.8; pivot.add(body);
    cam.position.set(0, 2.8, -16); cam.lookAt(0, 2.8, 0);
    buildAvatarInto(body, av, false);
    gl.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    panel.append(gl.domElement, svg);
    const find = id => (av.items && av.items[id]) || CATALOG.find(i => i.id === id);
    const tags = PARTS.map(([title, y, left, top, slots]) => {
      const bubble = el('div', '', null, 'position:absolute;left:' + left + '%;top:' + top + '%;width:33%;box-sizing:border-box;border:2px solid #fff;border-radius:50%;padding:12px 6px;text-align:center;font-size:11px;background:#2b2d2fdd;pointer-events:none');
      const worn = slots.map(([k, cat]) => [cat, av.equipped[k] && find(av.equipped[k])]).filter(w => w[1]);
      bubble.append(...(worn.length ? worn.map(([cat, it]) => { const d = el('div'); d.append(el('b', cat + ': '), el('span', it.name)); return d; }) : [el('b', title + ': '), el('span', 'None')]));
      const line = document.createElementNS(NS, 'line'), dot = document.createElementNS(NS, 'circle');
      line.setAttribute('stroke', '#fff'); line.setAttribute('stroke-width', 2); dot.setAttribute('r', 5); dot.setAttribute('fill', '#fff');
      svg.append(line, dot); panel.append(bubble);
      return { y, left, bubble, line, dot };
    });
    let drag = null;
    panel.onpointerdown = e => { drag = [e.clientX, e.clientY]; panel.setPointerCapture(e.pointerId); };
    panel.onpointerup = panel.onpointercancel = () => drag = null;
    panel.onpointermove = e => {
      if (!drag) return;
      pivot.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), (e.clientX - drag[0]) * .012);
      pivot.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), (drag[1] - e.clientY) * .012);
      drag = [e.clientX, e.clientY];
    };
    let started = false;
    (function frame() {
      if (panel.isConnected && shade.style.display !== 'none') {
        started = true;
        const w = panel.clientWidth, h = panel.clientHeight;
        gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); stage.updateMatrixWorld(true); gl.render(stage, cam);
        tags.forEach(t => {   // the dots stay on their body part while it spins
          const p = body.localToWorld(new THREE.Vector3(0, t.y, 0)).project(cam), x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h, b = t.bubble;
          t.line.setAttribute('x1', b.offsetLeft + (t.left < 50 ? b.offsetWidth : 0)); t.line.setAttribute('y1', b.offsetTop + b.offsetHeight / 2);
          t.line.setAttribute('x2', x); t.line.setAttribute('y2', y); t.dot.setAttribute('cx', x); t.dot.setAttribute('cy', y);
        });
      } else if (started) return;
      requestAnimationFrame(frame);
    })();
    return panel;
  }
  function chat(p) {
    const id = open('Chat with ' + p.name), log = el('div', '', null, 'height:260px;overflow:auto;background:#1b1c1e;border-radius:8px;padding:8px'), inp = el('input', '', null, 'width:72%;padding:9px;border-radius:8px;border:0'); inp.maxLength = 200;
    let shown = '';
    const paint = r => { if (id !== view || !r.ok) return; const sig = JSON.stringify(r.messages); if (sig === shown) return; shown = sig; log.replaceChildren(...r.messages.map(m => el('div', (m.from === r.me ? 'You: ' : p.name + ': ') + m.text))); log.scrollTop = log.scrollHeight; };
    const send = async () => { const text = inp.value.trim(); if (!text) return; inp.value = ''; paint(await call('/api/dm', { id:p.id, text })); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') send(); };
    box.append(log, inp, el('button', 'Send', send));
    const poll = async () => paint(await api('/api/dm?id=' + p.id)); poll(); chatTimer = setInterval(poll, 3000);
  }
  row.replaceChildren(circle('Add Friends', '+', () => ACCT ? search() : toast('Log in to add friends.')));
  // ---- joining friends ----
  async function join(f) {
    const r = await call('/api/join', { id:f.id }); if (!r.ok) return;
    if (r.asked) return toast('Join request sent to ' + esc(f.name) + '.');
    if (!GAMES.some(g => g.id === r.game)) return toast('That game has not loaded here. Refresh and try again.');
    close(); startGame(r.game); await enterRoom('public', { game:r.game, join:r.room });
  }
  const popups = el('div', '', null, 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:9800;width:min(360px,94vw)');
  document.body.append(popups);
  const showing = new Map();
  setInterval(async () => {
    if (!ACCT) return;
    const r = await apiPost('/api/presence', { game:state.activeGame || '', room:relay.room || '', code:net.kind === 'private' ? net.code : '' }); if (!r.ok) return;
    showing.forEach((box, id) => { if (!r.asks.some(p => p.id === id)) { box.remove(); showing.delete(id); } });
    r.asks.forEach(p => {
      if (showing.has(p.id)) return;
      const box = el('div', p.name + ' would like to join you', null, 'background:#2b2d2f;color:#fff;border-radius:12px;padding:12px;margin-bottom:8px;text-align:center;box-shadow:0 8px 30px #0008'), row2 = el('div');
      const answer = ok => () => { box.remove(); apiPost('/api/join-answer', { id:p.id, ok }); };
      row2.append(el('button', 'Deny', answer(false), 'background:#d63a3a'), el('button', 'Accept', answer(true), 'background:#16a34a'));
      box.append(row2); popups.append(box); showing.set(p.id, box);
    });
    if (r.go) { toast(esc(r.go.name) + ' accepted. Joining...'); close(); await joinPrivate(r.go.code); }
  }, 4000);
  // ---- chat filter ----
  let terms = []; fetch('moderation-terms.json').then(r => r.json()).then(j => terms = j.terms).catch(() => {});
  window.cleanChat = t => terms.reduce((s, w) => s.replace(new RegExp(w, 'gi'), '#'.repeat(w.length)), String(t));
  setTimeout(() => { const show = window.showChatBubble; if (show) window.showChatBubble = (root, t) => show(root, window.cleanChat(t)); }, 0);
  refresh(); setInterval(() => { if (!state.activeGame && !document.hidden) refresh(); }, 6000);
  let who = ACCT && ACCT.id; setInterval(() => { const now = ACCT && ACCT.id; if (now !== who) { who = now; close(); refresh(); } }, 1500);
})();
