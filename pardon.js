// Owner-only pardon panel, shared by the home screen and the ban screen.
// Access is decided by the server: every call needs an owner account's token, so nothing here can be unlocked from the browser.
window.openPardonPanel = function (opts) {
  opts = opts || {};
  var token = opts.token || '', base = opts.apiUrl || '';
  var old = document.getElementById('pd-overlay'); if (old) old.remove();
  var ov = document.createElement('div'); ov.id = 'pd-overlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.7);display:grid;place-items:center;font:14px system-ui,Segoe UI,sans-serif;color:#f5f5f5';
  var box = document.createElement('div');
  box.style.cssText = 'width:min(560px,94vw);max-height:86vh;overflow:auto;background:#2b2d2f;border-radius:14px;padding:18px';
  ov.appendChild(box); document.body.appendChild(ov);
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var btn = 'border:0;border-radius:8px;padding:8px 14px;background:#335fff;color:#fff;font-weight:700;cursor:pointer';
  var inp = 'width:100%;padding:10px;border-radius:8px;border:2px solid #444;background:#1f2123;color:#fff;margin:6px 0;box-sizing:border-box';
  function call(path, o) {
    o = o || {}; o.headers = Object.assign({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, o.headers || {});
    return fetch(base + path, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }
  function fmt(ms) { var d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.ceil(ms % 36e5 / 6e4); return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + (d ? '' : m + 'm'); }
  function close() { ov.remove(); }

  function loginView(msg) {
    box.innerHTML = '<h2 style="margin:0 0 8px">Owner login</h2><p style="color:#c4c7ca;margin:0 0 8px">Sign in with an owner account to pardon players.</p>' +
      '<input id="pd-u" placeholder="Username" style="' + inp + '"><input id="pd-p" type="password" placeholder="Password" style="' + inp + '">' +
      '<div id="pd-m" style="color:#ff7b72;min-height:20px">' + esc(msg || '') + '</div>' +
      '<button id="pd-go" style="' + btn + '">Log in</button> <button id="pd-x" style="' + btn + ';background:#444">Close</button>';
    box.querySelector('#pd-x').onclick = close;
    box.querySelector('#pd-go').onclick = function () {
      fetch(base + '/api/owner-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: box.querySelector('#pd-u').value, password: box.querySelector('#pd-p').value }) })
        .then(function (r) { return r.json(); }).then(function (j) { if (j && j.token) { token = j.token; panelView(); } else loginView((j && j.error) || 'Owner login failed.'); })
        .catch(function () { loginView('Could not reach the server.'); });
    };
  }

  function panelView() {
    box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">Pardon accounts</h2><button id="pd-x" style="' + btn + ';background:#444">Close</button></div>' +
      '<input id="pd-q" placeholder="Search usernames" style="' + inp + '"><div id="pd-h" style="color:#c4c7ca;margin:4px 0 8px"></div><div id="pd-list"></div>';
    box.querySelector('#pd-x').onclick = close;
    var q = box.querySelector('#pd-q'), list = box.querySelector('#pd-list'), head = box.querySelector('#pd-h'), t = null;
    function load() {
      call('/api/owner-search?q=' + encodeURIComponent(q.value.trim())).then(function (j) {
        if (j.status === 401 || j.status === 403) { token = ''; loginView('Please log in as an owner.'); return; }
        var a = j.accounts || []; head.textContent = j.recent ? 'Recently banned' : 'Search results';
        if (!a.length) { list.innerHTML = '<p style="color:#c4c7ca">' + (j.recent ? 'No one has been banned yet.' : 'No accounts match.') + '</p>'; return; }
        list.innerHTML = a.map(function (x) {
          var b = x.banned;   // greyed out unless the account is actively banned
          return '<div style="display:flex;align-items:center;gap:10px;padding:9px 10px;margin:6px 0;border-radius:10px;background:#1f2123;' + (b ? '' : 'opacity:.4;filter:grayscale(1)') + '">' +
            '<div style="flex:1;min-width:0"><b>' + esc(x.name) + '</b> <span style="color:#9aa0a6">#' + esc(x.id) + '</span><div style="font-size:12px;color:#c4c7ca">' +
            (b ? 'Banned, ' + fmt(x.until - Date.now()) + ' left (offense ' + x.n + ')' : (x.n ? 'Not banned now (past offenses: ' + x.n + ')' : 'Not banned')) + '</div></div>' +
            '<button data-id="' + esc(x.id) + '" ' + (b ? '' : 'disabled') + ' style="' + btn + (b ? '' : ';background:#555;cursor:not-allowed') + '">Pardon</button></div>';
        }).join('');
        list.querySelectorAll('button[data-id]:not([disabled])').forEach(function (bt) {
          bt.onclick = function () { bt.disabled = true; call('/api/owner-pardon', { method: 'POST', body: JSON.stringify({ id: bt.dataset.id }) }).then(function (r) { if (r.ok) load(); else { bt.disabled = false; alert(r.error || 'Could not pardon.'); } }); };
        });
      }).catch(function () { head.textContent = 'Could not reach the server.'; });
    }
    q.oninput = function () { clearTimeout(t); t = setTimeout(load, 250); };
    load();
  }

  if (token) panelView(); else loginView();
};
