// Support features: block/mute a player's chat (Players tab), account deletion request,
// and showing the tutorial the first time someone starts a game.
(() => {
  // ---- Block / mute ----
  if (!Array.isArray(state.blockedAids)) state.blockedAids = [];
  function isBlockedRp(rp) { return !!(rp && rp.aid && state.blockedAids.includes(rp.aid)); }
  function toggleBlock(rp) {
    if (!rp || !rp.aid) { alert("This player can't be blocked right now (no account found for them)."); return; }
    const i = state.blockedAids.indexOf(rp.aid);
    if (i >= 0) state.blockedAids.splice(i, 1); else state.blockedAids.push(rp.aid);
    saveState(); renderPause();
  }

  const baseHandlePeerData = handlePeerData;
  handlePeerData = function (id, d) {
    if (d && d.type === 'chat' && isBlockedRp(remotePlayers.get(id))) return; // swallow chat from a blocked player
    return baseHandlePeerData(id, d);
  };

  const baseRenderPause = renderPause;
  renderPause = function () {
    baseRenderPause();
    if (pTab !== 'players') return;
    const rows = document.querySelectorAll('#p-body .srow');
    serverPlayers().forEach(([, rp], i) => {
      const row = rows[i + 1]; // row 0 is "You"
      if (!row) return;
      const b = document.createElement('button');
      b.className = 'btn'; b.style.marginLeft = '6px';
      b.textContent = isBlockedRp(rp) ? '🔊 Unblock' : '🔇 Block';
      b.onclick = () => toggleBlock(rp);
      row.appendChild(b);
    });
  };

  // ---- Account deletion request ----
  const idEl = document.getElementById('acct-id');
  if (ACCT && idEl) {
    const idRow = idEl.closest('div');
    const delBtn = document.createElement('button');
    delBtn.className = 'btn'; delBtn.style.cssText = 'margin-top:8px;display:block';
    delBtn.textContent = 'Delete my account';
    delBtn.onclick = async () => {
      if (!confirm('This permanently deletes your BlockyVerse account, avatar, items and stats. This cannot be undone. Continue?')) return;
      delBtn.disabled = true; delBtn.textContent = 'Deleting…';
      const r = await api('/api/delete-account', { method: 'POST' });
      if (r && r.ok) { try { localStorage.removeItem(ACC_KEY); localStorage.removeItem(TOK_KEY); } catch (_) {} location.reload(); return; }
      delBtn.disabled = false; delBtn.textContent = 'Delete my account';
      alert('We couldn\'t delete your account automatically (' + (r && r.error || 'the server didn\'t allow it') + '). Email un1block3d@gmail.com from the address tied to this account with your account ID (' + ACCT.id + ') and we\'ll remove it for you.');
    };
    idRow.insertAdjacentElement('afterend', delBtn);
  }

  // ---- First-time tutorial ----
  const baseStartGame = startGame;
  startGame = function (id, opts) {
    baseStartGame(id, opts);
    if (!state.sawTutorial) {
      state.sawTutorial = true; saveState();
      setTimeout(() => { if (window.bvShowTutorial) window.bvShowTutorial(false); }, 300);
    }
  };
})();
