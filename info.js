// Game info page. Players: button in the top left. Owner accounts: button 2 inches under "Pardon accounts".
// Also provides the first-time tutorial overlay (triggered from support.js) and a "what's new" log.
(() => {
  const owner = isOwner();
  const SUPPORT_EMAIL = 'un1block3d@gmail.com';

  // What's new: add a new {date, text} entry to the top of this list whenever you ship something.
  const CHANGELOG = [
    { date:'2026-12-28', text:'Added this info page, a short first-time tutorial, block/mute, and a way to request account deletion.' }
  ];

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
    const news = CHANGELOG.map(c => '<li><span style="color:var(--mut)">' + c.date + '</span> — ' + c.text + '</li>').join('');
    box.innerHTML = '<button class="btn" style="float:right">✕</button>'
      + '<h2>About BlockyVerse</h2>'
      + '<p>BlockyVerse is a blocky multiplayer game world. Play games, dress up your avatar, and build games of your own.</p>'
      + '<h3>What you can do</h3><ul>'
      + '<li><b>Games:</b> play official games or ones made by other players.</li>'
      + '<li><b>Avatar &amp; Shop:</b> change how you look.</li>'
      + '<li><b>Create and Studio:</b> make your own items and games.</li>'
      + '<li><b>Daily reward:</b> log in each day to claim Tix.</li>'
      + '<li><b>Friends:</b> add friends, chat, and play together.</li></ul>'
      + '<p><button class="btn btn-blue" id="info-tut-btn">🎮 Replay the tutorial</button></p>'
      + '<h3>Official games</h3><ul>' + games + '</ul>'
      + '<h3>Staying safe</h3><p>Report rule-breakers from the in-game menu. The server host handles server bans and the site owner handles website bans. You can also block a player from the Players tab of the pause menu to stop seeing their chat. Guests can\'t chat or customize.</p>'
      + '<h3>Support</h3><ul>'
      + '<li><b>Questions or anything else:</b> email <a href="mailto:' + SUPPORT_EMAIL + '" style="color:#6fa8ff">' + SUPPORT_EMAIL + '</a>.</li>'
      + '<li><b>Think a ban was a mistake?</b> Email the address above with your account ID (shown on your Avatar screen) and which server banned you, and the site owner will take a look.</li>'
      + '<li><b>Want your account deleted?</b> Use the "Delete my account" button on your Avatar screen, or email the address above if that doesn\'t work.</li></ul>'
      + '<h3>What\'s new</h3><ul>' + news + '</ul>';
    box.querySelector('button').onclick = close;
    box.querySelector('#info-tut-btn').onclick = () => showTutorial(true);
    shade.style.display = 'grid'; box.scrollTop = 0;
  }

  // ---- First-time tutorial: a quick run-through of the controls, shown once, or any time from the info page ----
  function showTutorial(fromInfoPage) {
    box.innerHTML = '<button class="btn" style="float:right">✕</button>'
      + '<h2>Quick start</h2>'
      + '<div class="srow"><span>Move</span><b>W A S D / Arrow keys</b></div>'
      + '<div class="srow"><span>Jump</span><b>Space</b></div>'
      + '<div class="srow"><span>Rotate camera</span><b>Drag mouse / Q E</b></div>'
      + '<div class="srow"><span>Zoom (all the way in = first person)</span><b>Mouse wheel</b></div>'
      + '<div class="srow"><span>Shift Lock</span><b>Shift</b></div>'
      + '<div class="srow"><span>Chat</span><b>Enter</b></div>'
      + '<div class="srow"><span>Menu (pause, report, settings)</span><b>Esc</b></div>'
      + '<div class="srow"><span>Mobile</span><b>Joystick + Jump button</b></div>'
      + '<p style="font-size:13px;color:var(--mut);margin-top:10px">Open this again anytime from the ℹ Info page. Having a problem with another player? Open the menu (Esc) and use Report.</p>'
      + '<button class="btn btn-blue" id="info-tut-ok" style="margin-top:6px">' + (fromInfoPage ? 'Close' : "Got it, let's play") + '</button>';
    box.querySelector('button').onclick = close;
    box.querySelector('#info-tut-ok').onclick = close;
    shade.style.display = 'grid'; box.scrollTop = 0;
  }
  window.bvShowTutorial = showTutorial;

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
