(() => {
  const el = (tag, text, fn, css) => { const e = document.createElement(tag); e.textContent = text || ''; if (fn) e.onclick = fn; e.style.cssText = (tag === 'button' ? 'margin:3px;padding:7px 11px;border:0;border-radius:8px;background:#335fff;color:#fff;font-weight:700;cursor:pointer;' : '') + (css || ''); return e; };
  const box = el('div', '', null, 'display:none;position:fixed;left:50%;top:110px;transform:translateX(-50%);z-index:9001;width:min(460px,94vw);max-height:70vh;overflow:auto;background:#2b2d2f;color:#fff;border-radius:14px;padding:14px;box-shadow:0 12px 40px #0008;font:14px system-ui');
  document.body.append(box);
  const openPage = name => { box.style.display = 'block'; show(name); };
  // each category gets its own tab in the top menu
  const tabButtons = ['Buy Tix', 'Games', 'Report', 'Review'].map(name => {
    const b = el('button', '', () => openPage(name)); b.style.cssText = ''; b.className = 'tab-btn';
    b.textContent = { 'Buy Tix':'Buy Tix', Games:'Charts', Report:'Report', Review:'Review' }[name];
    document.getElementById('main-tabs').append(b); return b;
  });
  document.querySelectorAll('#main-tabs [data-tab]').forEach(b => b.addEventListener('click', () => { box.style.display = 'none'; }));
  let reviewer = false, checked = null;
  setInterval(async () => {
    const me = ACCT ? ACCT.id : null;
    if (me === checked) return;
    checked = me; reviewer = false;
    if (me) { const r = await api('/api/social'); reviewer = !!r.reviewer; if (!r.ok) checked = null; }
  }, 3000);
  setInterval(() => { tabButtons[3].style.display = reviewer ? '' : 'none'; }, 1000);
  const call = async (p, b) => { const r = await (b ? apiPost(p, b) : api(p)); if (!r.ok) toast(r.error || 'That did not work.'); return r; };

  // the server's numbers replace whatever the browser has
  function apply(r) {
    if (!r.ok) return r;
    state.tix = r.tix; state.owned = [...new Set([...state.owned, ...r.owned])];
    if (r.daily) state.lastDaily = new Date().toDateString();
    r.quests.forEach(id => { state.quests[id] = { ...(state.quests[id] || { prog:QUESTS_DEF.find(d => d.id === id).goal }), claimed:true }; });
    updateCurrencyUI('tix');
    return r;
  }
  window.wallet = async (path, body) => apply(await call('/api/wallet/' + path, body || {}));
  async function claim() { const before = state.tix, r = apply(await call('/api/shop/claim', {})); if (r.ok && r.tix > before) toast('+' + (r.tix - before) + ' Tix added!'); }
  const sync = async () => { if (ACCT && !document.hidden) { const r = await api('/api/wallet'); apply(r); } };
  setTimeout(sync, 8000); setInterval(sync, 60000);
  const tabs = {
    'Buy Tix'(v) {
      [['small', '400 Tix · $0.99'], ['medium', '2,200 Tix · $4.99'], ['large', '4,800 Tix · $9.99']].forEach(([pack, label]) =>
        v.append(el('button', label, async () => { const r = await call('/api/shop/buy', { pack }); if (r.ok) location.href = r.url; })));
      v.append(el('p', 'Ask whoever pays the bill before buying.'), el('button', 'I paid, add my Tix', claim));
    },
    async Games(v) {
      const r = await call('/api/social'); if (!r.ok) return;
      const n = g => (r.likes[g.id] || []).length, fav = g => r.favs.includes(g.id);
      [...GAMES].sort((p, q) => fav(q) - fav(p) || n(q) - n(p)).forEach(g => {
        const row = el('div', (g.title || g.name || g.id) + ' ');
        row.append(el('button', '👍 ' + n(g), async () => { await call('/api/like', { game:g.id }); show('Games'); }),
          el('button', fav(g) ? '★' : '☆', async () => { await call('/api/fav', { game:g.id }); show('Games'); }),
          el('button', 'Play', () => { box.style.display = 'none'; startGame(g.id); }));
        v.append(row);
      });
    },
    async Report(v) {
      const who = el('input'), why = el('input'); who.placeholder = 'Username'; why.placeholder = 'What happened?';
      who.style.cssText = why.style.cssText = 'width:95%;margin:3px';
      v.append(who, why, el('button', 'Send report', async () => { if (who.value && why.value && (await call('/api/report', { who:who.value, why:why.value })).ok) { toast('Report sent.'); show('Report'); } }));
    },
    async Review(v) {
      const r = await call('/api/reports'); if (!r.ok) return;
      if (!r.reports.length) v.append(el('p', 'No open reports.'));
      r.reports.forEach(q => {
        const row = el('p', q.byName + ' reported ' + q.who + ': ' + q.why + ' ');
        if (q.audio) { const au = document.createElement('audio'); au.controls = true; au.src = 'data:audio/webm;base64,' + q.audio; au.style.cssText = 'display:block;max-width:260px;margin:4px 0'; row.append(au); }
        row.append(el('button', 'Done', async () => { await call('/api/report-close', { id:q.id }); show('Review'); }));
        v.append(row);
      });
    }
  };
  // saved outfits sit inside the Avatar tab, under the item categories
  const outfits = el('div', '', null, 'margin:8px 0');
  const cats = document.querySelector('[data-cat="acc"]').parentElement;
  cats.after(outfits);
  function drawOutfits() {
    state.outfits = state.outfits || [];
    const done = () => { saveState(); drawOutfits(); };
    outfits.replaceChildren(el('b', 'My outfits '), el('button', '+ Save current', () => { state.outfits = [...state.outfits, { ...state.equipped }].slice(-10); done(); }));
    state.outfits.forEach((o, i) => outfits.append(
      el('button', 'Wear ' + (i + 1), () => { state.equipped = { ...o }; saveState(); syncAllAvatars(); renderAvatarItems(); }, 'background:#45484b;margin-right:0'),
      el('button', '✕', () => { state.outfits.splice(i, 1); done(); }, 'background:#45484b;margin-left:1px')));
  }
  drawOutfits();
  document.querySelector('#main-tabs [data-tab="avatar"]').addEventListener('click', drawOutfits);
  let n = 0;
  async function show(name) {
    const id = ++n, v = el('div'), bar = el('div');
    bar.append(el('b', name === 'Games' ? 'Charts' : name, null, 'font-size:18px;margin-right:10px'), el('button', '✕', () => { box.style.display = 'none'; }, 'float:right;background:#45484b'));
    await tabs[name](v);
    if (id === n) box.replaceChildren(bar, v);
  }
  if (/[?&]paid=1/.test(location.search)) setTimeout(() => { claim(); history.replaceState(null, '', location.pathname); }, 8000);
})();
