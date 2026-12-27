// Rule Board, Terms of Service, Privacy Policy: linked from Settings and required at signup.
(() => {
  const el = (tag, html, css) => { const e = document.createElement(tag); if (html) e.innerHTML = html; if (css) e.style.cssText = css; return e; };
  const RULES = `<h3>Rule Board</h3><ol>
<li>Be kind. No harassment, hate speech, or targeting other players.</li>
<li>No sexual, extremely violent, or otherwise inappropriate content in builds, avatars, chat, or voice chat.</li>
<li>No cheating, exploiting bugs, or using outside tools to gain an advantage.</li>
<li>Don't impersonate the owner, staff, or other players.</li>
<li>Follow instructions from the server host and site owner.</li>
<li>Breaking these rules can lead to a kick, a server ban, or a website ban depending on severity.</li></ol>`;
  const TOS = `<h3>Terms of Service</h3><p>By using BlockyVerse you agree to the following.</p><ol>
<li>You must be old enough to use this service under the laws where you live, and meet any age requirement your region sets for agreeing to these terms yourself.</li>
<li>Follow the Rule Board and any instructions from server hosts and the site owner.</li>
<li>Content you upload (avatars, models, games, scripts) must be your own work or something you have the right to use, and must follow the Rule Board. We may remove content or accounts that break these terms.</li>
<li>Scripts you write run in a sandboxed environment and may be reviewed if reported.</li>
<li>Voice chat, in-game chat, and uploads may be reviewed for moderation as described in the Privacy Policy.</li>
<li>The service is provided "as is," without guarantees it will always be available or error-free.</li>
<li>These terms may change over time; continuing to use BlockyVerse after a change means you accept the update.</li></ol>`;
  const PRIVACY = `<h3>Privacy Policy</h3><p>This explains what BlockyVerse stores and why.</p><ol>
<li><b>Account data:</b> your username, a securely hashed password (we never store your actual password), and your account ID.</li>
<li><b>Content you create:</b> avatars, uploaded items and models, games you publish, and your bio.</li>
<li><b>Friends and chat:</b> your friends list, and a short recent window of in-game chat and direct messages, kept to help review reports.</li>
<li><b>Voice chat:</b> voice chat is off until you connect it, and your microphone is only active while unmuted. While you are unmuted and connected, a short rolling clip of the audio (yours and the players you are in voice chat with) may be kept on your device. If you file a report and choose to attach it, that clip is uploaded and kept only until the report is reviewed, then deleted.</li>
<li><b>Moderation:</b> an automated check reviews uploads and may flag unclear ones for the site owner to personally review before they are published or stay removed.</li>
<li><b>What we don't do:</b> we don't sell your data, and we don't record anything from a muted microphone.</li>
<li>Contact the site owner through the in-game report tools with any privacy questions.</li></ol>`;
  const PAGES = { Rules:RULES, 'Terms of Service':TOS, 'Privacy Policy':PRIVACY };
  const shade = el('div', '', 'display:none;position:fixed;inset:0;z-index:9700;background:#000a;place-items:center');
  const box = el('div', '', 'width:min(560px,92vw);max-height:84vh;overflow:auto;background:#2b2d2f;color:#fff;border-radius:14px;padding:20px;font:14px system-ui;line-height:1.5');
  shade.append(box); document.body.append(shade); shade.onclick = e => { if (e.target === shade) shade.style.display = 'none'; };
  const tabs = el('div', '', 'display:flex;gap:6px;margin-bottom:10px');
  Object.keys(PAGES).forEach(name => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = name; b.onclick = () => show(name); tabs.append(b); });
  const body = el('div');
  function show(name) { shade.style.display = 'grid'; body.innerHTML = PAGES[name]; }
  const closeBtn = document.createElement('button'); closeBtn.textContent = '✕'; closeBtn.onclick = () => shade.style.display = 'none'; closeBtn.style.cssText = 'float:right;background:#45484b;border:0;color:#fff;border-radius:8px;padding:4px 10px;cursor:pointer';
  box.append(closeBtn, tabs, body);
  window.showLegal = show;

  // a link anyone can open from Settings
  const basePause = renderPause;
  renderPause = () => {
    basePause(); if (pTab !== 'settings') return;
    const row = document.createElement('div'); row.className = 'srow';
    row.innerHTML = '<span>Rules, Terms &amp; Privacy</span>'; const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'View'; b.onclick = () => show('Rules');
    row.append(b); $('p-body').append(row);
  };

  // required agreement checkbox on the signup form
  const go = document.getElementById('au-go');
  const agreeRow = el('div', '', 'display:none;margin-top:8px;font-size:12px;color:var(--mut)');
  const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'au-agree'; cb.style.marginRight = '6px';
  const links = ['Rules', 'Terms of Service', 'Privacy Policy'].map(n => { const a = document.createElement('a'); a.href = 'javascript:void 0'; a.textContent = n; a.style.color = '#6fa8ff'; a.onclick = () => show(n); return a; });
  const label = document.createElement('label'); label.append(cb, 'I agree to the ');
  links.forEach((a, i) => { label.append(a); if (i < links.length - 1) label.append(', '); });
  agreeRow.append(label); document.getElementById('au-err').before(agreeRow);
  const sync = () => { agreeRow.style.display = typeof auMode !== 'undefined' && auMode === 'signup' ? 'block' : 'none'; };
  setInterval(sync, 250); sync();
  go.addEventListener('click', e => {
    if (typeof auMode !== 'undefined' && auMode === 'signup' && !cb.checked) { e.stopImmediatePropagation(); document.getElementById('au-err').textContent = 'Please agree to the Rules, Terms of Service and Privacy Policy first.'; }
  }, true);
})();
