// Owner pardon panel. openPardonPanel({ token, apiUrl }) from the home screen (already logged in as owner),
// openPardonPanel({}) from the ban screen (asks for the owner's username + password first).
(function () {
  var CSS = '#bv-pardon{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);display:grid;place-items:center;font:15px system-ui,Segoe UI,sans-serif;color:#f5f5f5}' +
    '#bv-pardon .pbox{width:min(520px,94vw);max-height:86vh;overflow:auto;background:#2b2d2f;border-radius:14px;padding:18px;box-shadow:0 10px 40px rgba(0,0,0,.5)}' +
    '#bv-pardon h2{margin:0 0 6px;font-size:20px}#bv-pardon p{color:#c4c7ca;margin:4px 0 10px;font-size:13px;line-height:1.4}' +
    '#bv-pardon input{width:100%;box-sizing:border-box;background:#3a3c3f;border:0;border-radius:8px;padding:10px 12px;color:#fff;font:inherit;margin:4px 0}' +
    '#bv-pardon button{border:0;border-radius:8px;padding:9px 14px;font:inherit;font-weight:700;color:#fff;background:#335fff;cursor:pointer}' +
    '#bv-pardon button.red{background:#d63a3a}#bv-pardon button.grey{background:#45484b}#bv-pardon button:disabled{opacity:.5;cursor:wait}' +
    '#bv-pardon .row{display:flex;align-items:center;gap:10px;background:#34363a;border-radius:10px;padding:10px 12px;margin:6px 0}' +
    '#bv-pardon .row .nm{flex:1;min-width:0}#bv-pardon .row b{display:block;overflow:hidden;text-overflow:ellipsis}' +
    '#bv-pardon .row small{color:#9aa0a6}#bv-pardon .err{color:#ff8a80;font-size:13px;min-height:18px;margin-top:6px}#bv-pardon .ok{color:#4ade80}';
  function el(tag, props, kids) {
    var e = document.createElement(tag); Object.keys(props || {}).forEach(function (k) { if (k === 'text') e.textContent = props[k]; else if (k === 'class') e.className = props[k]; else e[k] = props[k]; });
    (kids || []).forEach(function (c) { e.appendChild(c); }); return e;
  }
  function fmt(ms) { var d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.ceil(ms % 36e5 / 6e4); return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + (d ? '' : m + 'm'); }

  window.openPardonPanel = function (opts) {
    opts = opts || {};
    var API = opts.apiUrl || ''; try { API = API || localStorage.getItem('bv_api_url') || ''; } catch (_) {}
    if (!API && !/(^|\.)railway\.app$|^localhost$|^127\.0\.0\.1$/i.test(location.hostname)) API = 'https://unblicked-roblox-production.up.railway.app';
    var token = opts.token || '';
    var old = document.getElementById('bv-pardon'); if (old) old.remove();
    if (!document.getElementById('bv-pardon-css')) { var st = el('style', { id: 'bv-pardon-css' }); st.textContent = CSS; document.head.appendChild(st); }
    var root = el('div', { id: 'bv-pardon' }), box = el('div', { class: 'pbox' }); root.appendChild(box); document.body.appendChild(root);
    function close() { root.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    root.addEventListener('mousedown', function (e) { if (e.target === root) close(); });

    // fetch that always explains what went wrong instead of a vague "cannot connect"
    function call(path, method, body) {
      return fetch(API + path, { method: method || 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined })
        .then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t); } catch (_) { j = { error: 'The server sent an unexpected reply (' + r.status + '). Is the server updated?' }; } j._status = r.status; return j; }); })
        .catch(function () { return { error: 'Could not reach the server. Check your connection, or that the server is running.', _status: 0 }; });
    }

    function loginView(msg) {
      box.innerHTML = '';
      var u = el('input', { placeholder: 'Owner username', autocomplete: 'username' }), p = el('input', { placeholder: 'Password', type: 'password', autocomplete: 'current-password' });
      var err = el('div', { class: 'err', text: msg || '' }), go = el('button', { text: 'Sign in as owner' });
      function submit() {
        go.disabled = true; err.textContent = '';
        call('/api/owner-login', 'POST', { name: u.value, password: p.value }).then(function (j) {
          go.disabled = false;
          if (j.ok && j.token) { token = j.token; listView(); } else err.textContent = j.error || 'Owner login failed.';
        });
      }
      go.onclick = submit; p.onkeydown = function (e) { if (e.key === 'Enter') submit(); };
      box.appendChild(el('h2', { text: 'Owner sign in' })); box.appendChild(el('p', { text: 'Only owner accounts can pardon bans. This sign-in lasts 2 hours.' }));
      box.appendChild(u); box.appendChild(p); box.appendChild(err);
      box.appendChild(el('div', { style: 'display:flex;gap:8px;margin-top:8px' }, [go, el('button', { class: 'grey', text: 'Close', onclick: close })]));
      u.focus();
    }

    function listView() {
      box.innerHTML = '';
      var q = el('input', { placeholder: 'Search a username or ID (empty = recently banned)' }), out = el('div'), err = el('div', { class: 'err' }), timer = null;
      box.appendChild(el('h2', { text: 'Pardon accounts' })); box.appendChild(el('p', { text: 'Pardoning ends the ban right away. The offense count stays, so a later ban still doubles.' }));
      box.appendChild(q); box.appendChild(err); box.appendChild(out);
      box.appendChild(el('div', { style: 'margin-top:10px' }, [el('button', { class: 'grey', text: 'Close', onclick: close })]));

      function load(note) {
        err.textContent = note || ''; err.className = note ? 'err ok' : 'err';
        call('/api/owner-search?q=' + encodeURIComponent(q.value.trim()), 'GET').then(function (j) {
          if (j._status === 401 || (j._status === 403 && !j.ok)) { token = ''; loginView(j._status === 403 ? 'This account is not an owner. Sign in with an owner account.' : 'Please sign in again.'); return; }
          if (!j.ok) { err.textContent = j.error || 'Search failed.'; return; }
          out.innerHTML = '';
          if (!j.accounts.length) { out.appendChild(el('p', { text: j.recent ? 'Nobody has been banned yet.' : 'No account matches that.' })); return; }
          j.accounts.forEach(function (a) {
            var left = a.until - Date.now(), banned = a.banned && left > 0;
            var info = el('div', { class: 'nm' }, [el('b', { text: a.name }), el('small', { text: 'ID ' + a.id + ' · ' + (banned ? 'banned, ' + fmt(left) + ' left' : 'not banned') + (a.n ? ' · offense ' + a.n : '') })]);
            var btn = el('button', { class: 'red', text: 'Pardon' }); if (!banned) { btn.disabled = true; btn.style.cursor = 'default'; btn.textContent = 'Clear'; }
            btn.onclick = function () {
              btn.disabled = true;
              call('/api/owner-pardon', 'POST', { id: a.id }).then(function (r) {
                if (r.ok) load('Pardoned ' + a.name + '.');
                else { btn.disabled = false; err.className = 'err'; err.textContent = r.error || 'Pardon failed.'; }
              });
            };
            out.appendChild(el('div', { class: 'row' }, [info, btn]));
          });
        });
      }
      q.oninput = function () { clearTimeout(timer); timer = setTimeout(load, 250); };
      load();
    }

    if (token) listView(); else loginView();
  };
})();
