// Verify Uploads tab (owners only; the server checks every request).
(() => {
  const el = (tag, text, fn, css) => { const e = document.createElement(tag); e.textContent = text || ''; if (fn) e.onclick = fn; e.style.cssText = (tag === 'button' ? 'margin:3px;padding:8px 14px;border:0;border-radius:8px;background:#45484b;color:#fff;font-weight:700;cursor:pointer;' : '') + (css || ''); return e; };
  const box = el('div', '', null, 'display:none;position:fixed;inset:64px 2vw 2vh;z-index:9100;background:#2b2d2f;color:#fff;border-radius:14px;padding:16px;overflow:auto');
  document.body.append(box);
  const tab = el('button', '', () => { box.style.display = 'block'; list(); }); tab.style.cssText = 'display:none'; tab.className = 'tab-btn'; tab.textContent = 'Verify Uploads';
  document.getElementById('main-tabs').append(tab);
  const tab2 = el('button', 'Chat Logs', () => { box.style.display = 'block'; chats(); }); tab2.style.cssText = 'display:none'; tab2.className = 'tab-btn';
  document.getElementById('main-tabs').append(tab2);

  setInterval(() => { const owner = !!(ACCT && ACCT.owner === true); tab.style.display = tab2.style.display = owner ? '' : 'none'; if (!owner || state.activeGame) box.style.display = 'none'; }, 1000);
  document.querySelectorAll('#main-tabs [data-tab]').forEach(b => b.addEventListener('click', () => box.style.display = 'none'));
  async function chats() {
    const n = ++turn, r = await api('/api/chat-log'); if (n !== turn) return;
    head('Chat Logs'); box.append(el('p', 'Recent in-game chat (filtered), for handling reports. Not a full permanent record.'));
    if (!r.ok) return box.append(el('p', r.error || 'Could not load.'));
    if (!r.log.length) return box.append(el('p', 'No chat yet.'));
    r.log.slice().reverse().forEach(m => box.append(el('div', new Date(m.at).toLocaleString() + ' · ' + m.game + ' · ' + m.name + ': ' + m.text, null, 'padding:3px 0;border-bottom:1px solid #444')));
  }
  let turn = 0;
  const head = title => box.replaceChildren(el('button', '✕', () => { box.style.display = 'none'; turn++; }, 'float:right'), el('h2', title));
  async function list() {
    const n = ++turn, r = await api('/api/review'); if (n !== turn) return;
    head('Verify Uploads'); if (!r.ok) return box.append(el('p', r.error || 'Could not load.'));
    if (!r.items.length) box.append(el('p', 'Nothing is waiting.'));
    r.items.forEach(i => box.append(el('button', i.kind + ': ' + i.title + ' · by ' + i.by + ' · ' + i.why, () => show(i), 'display:block;width:100%;text-align:left')));
  }
  function viewer(build) {
    const gl = new THREE.WebGLRenderer({ antialias:true }), stage = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 16 / 10, .1, 20000), pivot = new THREE.Group();
    gl.setSize(560, 350); gl.domElement.style.cssText = 'width:min(560px,100%);border-radius:10px;touch-action:none;cursor:grab';
    stage.background = new THREE.Color(0x1b1c1e); const sun = new THREE.DirectionalLight(0xffffff, .7); sun.position.set(3, 8, 5); stage.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1), sun, pivot);
    let zoom = 1, drag = null;
    build(obj => { const b = new THREE.Box3().setFromObject(obj), size = b.getSize(new THREE.Vector3()).length() || 1; obj.position.sub(b.getCenter(new THREE.Vector3())); pivot.add(obj); cam.userData.d = size * 1.2; });
    gl.domElement.onpointerdown = e => { drag = [e.clientX, e.clientY]; gl.domElement.setPointerCapture(e.pointerId); };
    gl.domElement.onpointerup = () => drag = null;
    gl.domElement.onpointermove = e => { if (!drag) return; pivot.rotation.y += (e.clientX - drag[0]) * .01; pivot.rotation.x += (e.clientY - drag[1]) * .01; drag = [e.clientX, e.clientY]; };
    gl.domElement.onwheel = e => { e.preventDefault(); zoom *= e.deltaY > 0 ? 1.1 : .9; };
    let seen = false;
    (function frame() { if (gl.domElement.isConnected && box.style.display !== 'none') { seen = true; const d = (cam.userData.d || 10) * zoom; cam.position.set(0, d * .35, d); cam.lookAt(0, 0, 0); gl.render(stage, cam); } else if (seen) { gl.dispose(); gl.forceContextLoss(); return; } requestAnimationFrame(frame); })();
    return gl.domElement;
  }
  async function show(i) {
    const n = ++turn, r = await api('/api/review-item?id=' + i.id); if (n !== turn) return;
    if (!r.ok) return toast(esc(r.error || 'Could not open it.'));
    head(i.kind + ': ' + i.title); box.append(el('p', 'Uploaded by ' + i.by + '. Flagged as unsure: ' + i.why));
    const src = r.body.item || r.body.game || {};
    // every picture and every piece of text in the upload
    const texts = [];
    (function walk(v, key) {
      if (typeof v === 'string') { if (/^data:image\/(png|jpe?g|webp|gif);/i.test(v)) { const img = el('img', '', null, 'max-width:min(360px,100%);max-height:300px;margin:6px;background:#888'); img.src = v; box.append(img); } else if (key !== 'color' && v.length > 1) texts.push(key + ': ' + v); }
      else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k));
    })(src, '');
    if (r.model) box.append(el('br'), viewer(add => { const bytes = Uint8Array.from(atob(r.model.data), c => c.charCodeAt(0)).buffer; new THREE.GLTFLoader().parse(r.model.ext === 'gltf' ? new TextDecoder().decode(bytes) : bytes, '', g => add(g.scene), () => toast('The model could not be shown.')); }));
    const parts = src.data && src.data.parts;
    if (parts && parts.length) box.append(el('br'), viewer(add => {
      const group = new THREE.Group();
      parts.slice(0, 2000).forEach(p => { if (!p || !p.p || !p.s) return; const m = new THREE.Mesh(new THREE.BoxGeometry(...p.s.map(Number)), new THREE.MeshLambertMaterial({ color:/^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#999999' })); m.position.set(...p.p.map(Number)); if (p.r) m.rotation.set(...p.r.map(v => v * Math.PI / 180)); group.add(m); });
      add(group);
    }), el('p', 'Parts are shown as simple blocks. Drag to turn, scroll to zoom.'));
    box.append(el('pre', texts.join('\n').slice(0, 20000), null, 'white-space:pre-wrap;background:#1b1c1e;padding:10px;border-radius:8px;max-height:260px;overflow:auto'));
    const decide = ok => async e => { e.target.disabled = true; const x = await apiPost('/api/review-decide', { id:i.id, ok }); toast(esc(x.ok ? (ok ? 'Accepted and published.' : 'Denied.') : x.error || 'That did not work.')); if (x.ok) list(); else e.target.disabled = false; };
    box.append(el('button', 'Accept', decide(true), 'background:#16a34a'), el('button', 'Deny', decide(false), 'background:#d63a3a'), el('button', 'Back', list));
  }
})();
