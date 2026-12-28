// Custom face uploads. A face is only usable after the server's auto mod approves it.
// Other players receive the face's ID, never the picture, and look it up in the server's approved list.
(() => {
  const register = f => { if (f && /^ugc_/.test(f.id) && f.moderationVersion === 1 && /^data:image\/png;base64,/.test(f.imgData || '')) FACE_BY_ID[f.id] = { id:f.id, name:String(f.name || 'Custom'), src:f.imgData }; return !!FACE_BY_ID[f && f.id]; };
  const isFace = x => x && /^\[face\] /.test(x.name || '');
  // pull faces out of the clothing lists so they never show up as wearable items
  const sweep = () => { for (let i = CATALOG.length - 1; i >= 0; i--) if (isFace(CATALOG[i])) { register(CATALOG[i]); CATALOG.splice(i, 1); } if (state.ugcItems) state.ugcItems = state.ugcItems.filter(x => !isFace(x)); };
  state.customFaces = (state.customFaces || []).filter(register);
  if (!GUEST && FACE_BY_ID[state.myFace]) state.face = state.myFace;
  sweep();
  const baseLoad = loadCommunityUgc;
  loadCommunityUgc = async () => { const ok = await baseLoad(); sweep(); return ok; };

  const shrink = (file, size) => new Promise((done, fail) => { const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; const k = Math.min(size / im.width, size / im.height), w = im.width * k, h = im.height * k; c.getContext('2d').drawImage(im, (size - w) / 2, (size - h) / 2, w, h); URL.revokeObjectURL(url); done(c.toDataURL('image/png')); };
    im.onerror = () => fail(new Error('That image could not be read.')); im.src = url; });

  async function upload(file, say) {
    if (GUEST || !TOKEN) return say('Log in to upload a face.');
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8e6) return say('Use a PNG, JPG or WebP under 8 MB.');
    say('Auto mod is checking your face...');
    try {
      let img = await shrink(file, 256); if (img.length >= 290000) img = await shrink(file, 128);
      const name = '[face] ' + (file.name.replace(/\.[^.]+$/, '').slice(0, 17) || 'Custom');
      // same moderated endpoint the clothing uploads use
      const r = await apiPost('/api/ugc', { item:{ cat:'shirt', name, price:0, icon:'🙂', color:'#ffffff', stripe:'#ffffff', accent:'#ffffff', ugc:true, imgData:img, imgMode:'chest' } });
      if (!r.ok || !r.item) return say('Not approved: ' + (r.error || 'the server rejected it.'));
      const face = { id:r.item.id, name:name.slice(7), imgData:r.item.imgData || img, moderationVersion:r.item.moderationVersion };
      if (!register(face)) return say('Not used: the server did not confirm it passed moderation.');
      state.customFaces = state.customFaces.filter(x => x.id !== face.id).concat(face).slice(-6);
      state.face = state.myFace = face.id; saveState(); syncAllAvatars(); broadcastState();
    } catch (e) { say('Upload failed: ' + (e.message || e)); }
  }

  let note = '';
  const baseRender = renderFaces;
  renderFaces = () => {
    baseRender(); const box = $('face-btns'); if (!box || GUEST) return;
    const button = (html, sel, click) => { const b = document.createElement('button'); b.className = 'face-btn' + (sel ? ' sel' : ''); b.innerHTML = html; b.onclick = click; box.appendChild(b); };
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { state.myFace = null; }));
    state.customFaces.forEach(f => FACE_BY_ID[f.id] && button('<img src="' + FACE_BY_ID[f.id].src + '" style="background:' + esc(state.skin) + '"><span>' + esc(f.name) + '</span>', state.face === f.id, () => { state.face = state.myFace = f.id; syncAllAvatars(); broadcastState(); }));
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp';
    const say = t => { note = t; const e = $('face-note'); if (e) e.textContent = t; };
    input.onchange = () => input.files[0] && upload(input.files[0], say);
    button('<span style="font-size:26px">＋</span><span>Upload</span>', false, () => input.click());
    const msg = document.createElement('div'); msg.id = 'face-note'; msg.textContent = note; msg.style.cssText = 'grid-column:1/-1;width:100%;font-size:12px;color:var(--mut)'; box.appendChild(msg);
  };

  const basePeer = handlePeerData; let asked = 0;
  handlePeerData = (id, d) => {
    basePeer(id, d);
    if (d && d.type === 'state' && /^ugc_/.test(d.face) && !FACE_BY_ID[d.face] && Date.now() - asked > 15000) { asked = Date.now(); loadCommunityUgc().then(() => { const rp = remotePlayers.get(id); if (rp) rp.sig = null; }); }
  };
  loadCommunityUgc().then(() => { if (!GUEST && FACE_BY_ID[state.myFace]) state.face = state.myFace; syncAllAvatars(); });
  renderFaces();
})();
