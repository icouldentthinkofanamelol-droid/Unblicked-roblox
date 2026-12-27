// Account recovery: get a code while logged in, use it if the password is forgotten.
(() => {
  const el = (tag, text, fn, css) => { const e = document.createElement(tag); e.textContent = text || ''; if (fn) e.onclick = fn; e.style.cssText = (tag === 'button' ? 'margin:6px 3px;padding:8px 12px;border:0;border-radius:8px;background:#335fff;color:#fff;font-weight:700;cursor:pointer;' : tag === 'input' ? 'display:block;width:100%;box-sizing:border-box;margin:5px 0;padding:9px;border-radius:8px;border:1px solid #888;' : '') + (css || ''); return e; };
  const input = (hint, type) => { const i = el('input'); i.placeholder = hint; i.type = type || 'text'; return i; };
  const codeBox = code => { const d = el('div', '', null, 'margin:8px 0'); d.append(el('b', 'Your recovery code. Write it down now, it is only shown once:'), el('div', code, null, 'font:700 17px monospace;user-select:all;padding:8px 0')); return d; };

  // logged in: a button next to the username box on My profile
  const nameBox = document.getElementById('rename-btn').closest('.row').parentElement;
  const mine = el('div', '', null, 'margin-top:12px'), pw = input('Current password', 'password'), out = el('div');
  mine.append(el('b', 'Account recovery'), pw, el('button', 'Get recovery code', async () => {
    const r = await apiPost('/api/recovery-new', { password:pw.value });
    pw.value = ''; out.replaceChildren(r.ok ? codeBox(r.code) : el('p', r.error || 'That did not work.'));
  }), out);
  nameBox.append(mine);

  // logged out: "Forgot password?" on the sign-in window
  const panel = el('div', '', null, 'display:none;margin-top:8px'), name = input('Username'), code = input('Recovery code'), next = input('New password', 'password'), msg = el('div');
  panel.append(name, code, next, el('button', 'Reset password', async () => {
    const r = await apiPost('/api/recover', { name:name.value.trim(), code:code.value, password:next.value });
    if (!r.ok) return msg.replaceChildren(el('p', r.error || 'That did not work.'));
    code.value = next.value = '';
    msg.replaceChildren(el('p', 'Password changed. You can log in now.'), codeBox(r.code));
  }), msg);
  document.querySelector('#auth .modal-box').append(el('button', 'Forgot password?', () => { panel.style.display = panel.style.display === 'none' ? '' : 'none'; }, 'background:none;color:#335fff;padding:4px 0'), panel);
})();
