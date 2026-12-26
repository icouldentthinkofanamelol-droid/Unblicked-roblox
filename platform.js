// Phones and tablets get a touch layout; computers get no on-screen controls.
(() => {
  const ua = navigator.userAgent;
  // iPads report themselves as Macs, and touchscreen laptops still count as computers
  const mobile = /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  document.body.classList.add(mobile ? 'is-mobile' : 'is-desktop');
  const css = document.createElement('style');
  css.textContent = `
    body.is-desktop .joy-zone, body.is-desktop .act-btns { display:none !important; }
    body.is-mobile #shiftlock-btn { font-size:0; padding:8px 10px; } body.is-mobile #shiftlock-btn::after { content:'🔒'; font-size:16px; }
    body.is-mobile input, body.is-mobile select, body.is-mobile textarea { font-size:16px !important; }
    body.is-mobile button { min-height:36px; touch-action:manipulation; }
    body.is-mobile .topbar { overflow-x:auto; } body.is-mobile .nav-tabs { flex:none; }
    body.is-mobile .layout { grid-template-columns:1fr; }
    body.is-mobile .hud-top { padding:6px; gap:4px; } body.is-mobile .hud-top .row { flex-wrap:wrap; gap:4px; }
    body.is-mobile .chat-box { top:104px; width:200px; max-width:52vw; } body.is-mobile .chat-log { max-height:60px; }
    body.is-mobile #lb { transform:scale(.8); transform-origin:top right; }
    body.is-mobile .joy-zone { left:max(16px, env(safe-area-inset-left)); bottom:max(16px, env(safe-area-inset-bottom)); }
    body.is-mobile .act-btns { right:max(16px, env(safe-area-inset-right)); bottom:max(20px, env(safe-area-inset-bottom)); }
    body.is-mobile .p-tabs { overflow-x:auto; } body.is-mobile .p-body { max-height:56vh; overflow-y:auto; }
  `;
  document.head.append(css);
})();
