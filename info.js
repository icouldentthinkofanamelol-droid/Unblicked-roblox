// Game info page. Players: button in the top left. Owner accounts: button 2 inches under "Pardon accounts".
(() => {
  const owner = isOwner();

  const shade = document.createElement('div');
  shade.style.cssText = 'display:none;position:fixed;inset:0;z-index:9600;background:#000a;place-items:center';
  const box = document.createElement('div');
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'About BlockyVerse');
  box.style.cssText = 'width:min(560px,92vw);max-height:84vh;overflow:auto;background:#2b2d2f;color:#fff;border-radius:14px;padding:20px;font-size:14px;line-height:1.5';
  shade.append(box); document.body.append(shade);
  const close = () => { shade.style.display = 'none'; };
  shade.onclick = e => { if (e.target === shade) close(); };
  // Escape closes this page without also opening the pause menu
  addEventListener('keydown', e => { if (e.code === 'Escape' && shade.style.display !== 'none') { e.stopImmediatePropagation(); close(); } }, true);

  function show() {
    const games = GAMES.filter(g => !g.custom).map(g => '<li><b>' + g.icon + ' ' + g.title + '</b>: ' + g.desc + '</li>').join('');
    box.innerHTML = '<button class="btn" style="float:right">✕</button>'
      + '<h2>About BlockyVerse</h2>'
      + '<p>BlockyVerse is a blocky multiplayer game world. Play games, dress up your avatar, and build games of your own.</p>'
      + '<h3>What you can do</h3><ul>'
      + '<li><b>Games:</b> play official games or ones made by other players.</li>'
      + '<li><b>Avatar &amp; Shop:</b> change how you look.</li>'
      + '<li><b>Create and Studio:</b> make your own items and games.</li>'
      + '<li><b>Daily reward:</b> log in each day to claim Tix.</li>'
      + '<li><b>Friends:</b> add friends, chat, and play together.</li></ul>'
      + '<h3>Official games</h3><ul>' + games + '</ul>'
      + '<h3>Staying safe</h3><p>Report rule-breakers from the in-game menu. The server host handles server bans and the site owner handles website bans. Guests can\'t chat or customize.</p>'
      + '<h3>Support</h3><p>Need help or have a question? Email <a href="mailto:un1block3d@gmail.com" style="color:#6fa8ff">un1block3d@gmail.com</a>.</p>';
    box.querySelector('button').onclick = close;
    shade.style.display = 'grid'; box.scrollTop = 0;
  }

  const btn = document.createElement('button');
  btn.id = 'info-btn'; btn.className = 'btn'; btn.textContent = 'ℹ Info'; btn.onclick = show;

  if (owner) {
    const pardon = document.getElementById('pardon-btn');
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:relative;margin-left:auto';
    pardon.before(wrap); wrap.append(pardon); pardon.style.marginLeft = '0';
    btn.style.cssText = 'position:absolute;right:0;top:calc(100% + 2in);z-index:2;white-space:nowrap;padding:8px 14px';
    wrap.append(btn);
  } else {
    btn.style.cssText = 'white-space:nowrap;padding:6px 10px;margin-right:4px';
    document.querySelector('.topbar .brand').before(btn);
  }
})();
