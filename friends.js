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
  const open = title => { close(); shade.style.display = 'grid'; box.replaceChildren(el('button', '✕', close, 'float:right;background:#45484b'), el('h3', title, null, 'margin:4px 0 10px')); return view; };
  const call = async (path, body) => { const r = await (body ? apiPost(path, body) : api(path)); if (!r.ok) toast(esc(r.error || 'That did not work.')); return r; };
  const circle = (label, letter, fn, dot) => {
    const c = el('div', letter, null, 'width:64px;height:64px;border-radius:50%;background:#45484b;display:grid;place-items:center;font-size:28px;color:#fff;margin:auto;border:3px solid ' + (dot ? '#22c55e' : 'transparent'));
    const w = el('div', '', fn, 'flex:none;width:78px;text-align:center;cursor:pointer;font-size:12px;overflow:hidden;text-overflow:ellipsis'); w.append(c, el('div', label)); return w;
  };
  const person = p => el('button', (p.online ? '🟢 ' : '') + p.name, () => profile(p.id), 'display:block;width:100%;text-align:left;background:#393b3d');
  let data = { friends:[], requests:[] };
  async function refresh() {
    if (!ACCT) { data = { friends:[], requests:[] }; row.replaceChildren(circle('Add Friends', '+', () => toast('Log in to add friends.'))); return; }
    const r = await api('/api/friends'); if (r.ok) data = r;
    row.replaceChildren(circle(data.requests.length ? 'Requests (' + data.requests.length + ')' : 'Add Friends', '+', search),
      ...data.friends.map(f => circle(f.name, f.name[0].toUpperCase(), () => profile(f.id), f.online)),
      circle('My profile', '☺', () => profile(ACCT.id)));
  }
  function search() {
    const id = open('Add friends'), q = el('input', '', null, 'width:94%;padding:9px;border-radius:8px;border:0'), out = el('div'); q.placeholder = 'Search any player (2+ letters)';
    let wait; q.oninput = () => { clearTimeout(wait); wait = setTimeout(async () => { const r = await call('/api/people?q=' + encodeURIComponent(q.value)); if (id === view && r.ok) out.replaceChildren(...(r.people.length ? r.people.map(person) : [el('p', 'No players found.')])); }, 300); };
    box.append(q, out, ...(data.requests.length ? [el('b', 'Friend requests'), ...data.requests.map(person)] : [])); q.focus();
  }
  async function profile(pid) {
    const id = open('Profile'), p = await call('/api/profile?id=' + encodeURIComponent(pid)); if (id !== view || !p.ok) return;
    box.append(el('h2', p.name, null, 'margin:0'), el('p', p.online ? '🟢 Online' : 'Offline'), el('b', 'Bio'), el('p', p.bio || 'No bio yet.', null, 'white-space:pre-wrap'), el('b', 'Wearing'), el('p', p.worn.join(', ') || 'Nothing to show.'));
    if (p.self) {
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
  function chat(p) {
    const id = open('Chat with ' + p.name), log = el('div', '', null, 'height:260px;overflow:auto;background:#1b1c1e;border-radius:8px;padding:8px'), inp = el('input', '', null, 'width:72%;padding:9px;border-radius:8px;border:0'); inp.maxLength = 200;
    let shown = '';
    const paint = r => { if (id !== view || !r.ok) return; const sig = JSON.stringify(r.messages); if (sig === shown) return; shown = sig; log.replaceChildren(...r.messages.map(m => el('div', (m.from === r.me ? 'You: ' : p.name + ': ') + m.text))); log.scrollTop = log.scrollHeight; };
    const send = async () => { const text = inp.value.trim(); if (!text) return; inp.value = ''; paint(await call('/api/dm', { id:p.id, text })); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') send(); };
    box.append(log, inp, el('button', 'Send', send));
    const poll = async () => paint(await api('/api/dm?id=' + p.id)); poll(); chatTimer = setInterval(poll, 3000);
  }
  refresh(); setInterval(() => { if (!state.activeGame && !document.hidden) refresh(); }, 20000);
  let who = ACCT && ACCT.id; setInterval(() => { const now = ACCT && ACCT.id; if (now !== who) { who = now; close(); refresh(); } }, 1500);
})();
