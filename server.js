// BlockyVerse account server: no dependencies, just Node 16+.
// Run: node server.js
// PORT (set by Railway; defaults to 3000 for local use only)
// OWNER_PASSWORD=your-secret-password (required to create the owner1234 account; no default)
// DATA_DIR=/data (optional: path of a persistent volume)
// OWNER_IDS=1234567890,...

const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = +process.env.PORT || 3000, DIR = __dirname, DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(DIR, 'data'), SAVES = path.join(DATA, 'saves');
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '';
if (!OWNER_PASSWORD) console.warn('OWNER_PASSWORD is not set: the reserved owner1234 account cannot be created.');

fs.mkdirSync(SAVES, { recursive:true });

const jf = f => path.join(DATA, f);
function readJSON(f, d) {
  try { return JSON.parse(fs.readFileSync(jf(f), 'utf8')); }
  catch (_) { return d; }
}
function writeJSON(f, v) {
  const t = jf(f) + '.tmp';
  fs.writeFileSync(t, JSON.stringify(v));
  fs.renameSync(t, jf(f));
}

const db = readJSON('accounts.json', { accounts:{}, usedIds:[], owners:[], bannedInstalls:{} });
if (!db.bannedInstalls) db.bannedInstalls = {};

const used = new Set(db.usedIds);
const names = new Map(Object.values(db.accounts).map(a => [a.name.toLowerCase(), a.id]));

(process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(id => /^\d{10}$/.test(id)).forEach(id => {
  if (!db.owners.includes(id)) db.owners.push(id);
});

const persist = () => {
  db.usedIds = [...used];
  writeJSON('accounts.json', db);
};

let secret;
try {
  secret = fs.readFileSync(jf('secret.key'), 'utf8');
} catch (_) {
  secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(jf('secret.key'), secret);
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = p => b64(p) + '.' + crypto.createHmac('sha256', secret).update(b64(p)).digest('base64url');

function verify(tok) {
  const [a, s] = String(tok || '').split('.');
  if (!a || !s) return null;

  const good = crypto.createHmac('sha256', secret).update(a).digest('base64url');
  if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;

  try {
    const p = JSON.parse(Buffer.from(a, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch (_) {
    return null;
  }
}

const hash = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');

function newId() {
  for (;;) {
    const id = String(crypto.randomInt(1e9, 1e10));
    if (!used.has(id)) {
      used.add(id);
      return id;
    }
  }
}

const hits = new Map();
function limited(ip, max = 12) {
  const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000);
  a.push(now);
  hits.set(ip, a);
  return a.length > max;
}

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;

function body(req, max) {
  return new Promise((res, rej) => {
    let n = 0, b = [];
    req.on('data', c => {
      n += c.length;
      if (n > max) {
        rej(new Error('too big'));
        req.destroy();
      } else b.push(c);
    });
    req.on('end', () => {
      try { res(JSON.parse(Buffer.concat(b).toString() || '{}')); }
      catch (e) { rej(e); }
    });
  });
}

const send = (res, code, o) => {
  res.writeHead(code, {
    'Content-Type':'application/json',
    'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Headers':'Content-Type, Authorization',
    'Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS',
    'Cache-Control':'no-store'
  });
  res.end(JSON.stringify(o));
};

const authed = req => {
  const p = verify((req.headers.authorization || '').replace(/^Bearer /, ''));
  return p && !p.o && db.accounts[p.id] ? db.accounts[p.id] : null;
};

const pub = a => ({ id:a.id, name:a.name, owner:db.owners.includes(a.id) });
const savePath = id => path.join(SAVES, id + '.json');

const MIME = {
  '.html':'text/html',
  '.js':'text/javascript',
  '.css':'text/css',
  '.json':'application/json',
  '.png':'image/png',
  '.jpg':'image/jpeg',
  '.glb':'model/gltf-binary',
  '.svg':'image/svg+xml'
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), ip = req.socket.remoteAddress;

  if (req.method === 'OPTIONS') return send(res, 204, {});

  if (url.pathname.startsWith('/api/')) {
    try {
      const r = url.pathname, m = req.method;

      if (r === '/api/ping') return send(res, 200, { ok:true });

      if (r === '/api/device-check' && (m === 'GET' || m === 'POST')) {
        let installId = url.searchParams.get('installId') || '';

        if (m === 'POST') installId = String((await body(req, 2048)).installId || '');

        const until = Number(db.bannedInstalls[installId] || 0);

        if (until > Date.now()) {
          return send(res, 403, {
            ok:false,
            banned:true,
            until,
            error:'This browser profile is blocked until the ban expires.'
          });
        }

        if (until) {
          delete db.bannedInstalls[installId];
          persist();
        }

        return send(res, 200, { ok:true, banned:false });
      }

      if (r === '/api/owner-ban' && m === 'POST') {
        const p = verify((req.headers.authorization || '').replace(/^Bearer /, ''));

        if (!p || !p.o || !db.owners.includes(p.id)) {
          return send(res, 403, { error:'Owner permission required.' });
        }

        const b = await body(req, 4096);
        const name = String(b.name || '').trim().toLowerCase();
        const days = Math.max(1, Math.min(3650, Number(b.days) || 1));
        const id = names.get(name), a = id && db.accounts[id];

        if (!a) return send(res, 404, { error:'Account not found.' });

        a.banUntil = Date.now() + days * 864e5;
        a.banReason = 'BlockyVerse rules';
        a.banCount = Math.max(a.banCount || 0, Number(b.offense) || 1);

        (a.installIds || []).forEach(install => {
          db.bannedInstalls[install] = a.banUntil;
        });

        persist();
        return send(res, 200, { ok:true, until:a.banUntil });
      }

      if (m === 'POST' && (r === '/api/signup' || r === '/api/login')) {
        if (limited(ip)) return send(res, 429, { error:'Too many attempts. Wait a minute.' });

        const b = await body(req, 4096);
        const name = String(b.name || '').trim();
        const pw = String(b.password || '');
        const installId = String(b.installId || '').slice(0,80);

        if (Number(db.bannedInstalls[installId] || 0) > Date.now()) {
          return send(res, 403, {
            banned:true,
            error:'This browser profile is blocked until the ban expires.'
          });
        }

        if (r === '/api/signup') {
          if (!NAME_RE.test(name)) return send(res, 400, { error:'Username: 3-16 letters, numbers or underscores.' });
          if (/^guest_/i.test(name)) return send(res, 400, { error:'Names starting with guest_ are reserved for guests.' });
          if (pw.length < 6 || pw.length > 100) return send(res, 400, { error:'Password must be 6-100 characters.' });

          const isOwnerName = name.toLowerCase() === 'owner1234';

          if (isOwnerName && (!OWNER_PASSWORD || pw !== OWNER_PASSWORD)) {
            return send(res, 400, { error:'That username is reserved.' });
          }

          if (names.has(name.toLowerCase())) {
            return send(res, 400, { error:'That username is taken.' });
          }

          const id = newId(), salt = crypto.randomBytes(16).toString('hex');

          db.accounts[id] = {
            id,
            name,
            salt,
            hash:hash(pw, salt),
            createdAt:Date.now(),
            installIds: installId ? [installId] : []
          };

          names.set(name.toLowerCase(), id);

          if (isOwnerName && !db.owners.includes(id)) db.owners.push(id);

          persist();

          console.log('new account', id, name, isOwnerName ? '(OWNER)' : '');

          return send(res, 200, Object.assign(pub(db.accounts[id]), {
            token:sign({ id, exp:Date.now() + 30 * 864e5 })
          }));
        }

        const a = db.accounts[names.get(name.toLowerCase())];

        const ok = a && crypto.timingSafeEqual(
          Buffer.from(hash(pw, a.salt), 'hex'),
          Buffer.from(a.hash, 'hex')
        );

        if (!ok) return send(res, 401, { error:'Wrong username or password.' });

        if (a.banUntil && a.banUntil > Date.now()) {
          (a.installIds || []).forEach(install => {
            db.bannedInstalls[install] = a.banUntil;
          });

          persist();

          return send(res, 403, {
            banned:true,
            until:a.banUntil,
            error:'This account is banned until the ban expires.'
          });
        }

        if (installId && !(a.installIds || []).includes(installId)) {
          a.installIds = a.installIds || [];
          a.installIds.push(installId);
          persist();
        }

        let save = null;
        try { save = JSON.parse(fs.readFileSync(savePath(a.id), 'utf8')); }
        catch (_) {}

        return send(res, 200, Object.assign(pub(a), {
          token:sign({ id:a.id, exp:Date.now() + 30 * 864e5 }),
          save
        }));
      }

      if (r === '/api/owner-check' && m === 'GET') {
        const p = verify(url.searchParams.get('tok'));

        return send(res, 200, {
          ok:!!(p && p.o && p.id === url.searchParams.get('id') && db.owners.includes(p.id))
        });
      }

      const a = authed(req);

      if (!a) return send(res, 401, { error:'Please log in again.' });

      if (r === '/api/me' && m === 'GET') return send(res, 200, pub(a));

      if (r === '/api/owner-token' && m === 'POST') {
        if (!db.owners.includes(a.id)) return send(res, 403, { error:'Not an owner.' });

        return send(res, 200, {
          tok:sign({ id:a.id, o:1, exp:Date.now() + 24 * 36e5 })
        });
      }

      if (r === '/api/rename' && m === 'POST') {
        const n = String((await body(req, 2048)).name || '').trim();

        if (!NAME_RE.test(n) || /^guest_/i.test(n) || n.toLowerCase() === 'owner1234') {
          return send(res, 400, { error:'That username is not allowed.' });
        }

        const cur = names.get(n.toLowerCase());

        if (cur && cur !== a.id) return send(res, 400, { error:'That username is taken.' });

        names.delete(a.name.toLowerCase());
        a.name = n;
        names.set(n.toLowerCase(), a.id);
        persist();

        return send(res, 200, pub(a));
      }

      if (r === '/api/save' && m === 'PUT') {
        const s = await body(req, 6e6);

        if (!s || typeof s !== 'object') return send(res, 400, { error:'bad save' });

        fs.writeFileSync(savePath(a.id), JSON.stringify(s));
        return send(res, 200, { ok:true });
      }

      if (r === '/api/save' && m === 'GET') {
        let s = null;
        try { s = JSON.parse(fs.readFileSync(savePath(a.id), 'utf8')); }
        catch (_) {}

        return send(res, 200, { save:s });
      }

      return send(res, 404, { error:'not found' });
    } catch (e) {
      return send(res, 400, { error:'Bad request.' });
    }
  }

  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';

  const f = path.normalize(path.join(DIR, p));

  if (!f.startsWith(DIR + path.sep) || f.startsWith(DATA) || /(^|[\\/])\./.test(path.relative(DIR, f)) || /server\.js$/.test(f)) {
    res.writeHead(404);
    return res.end();
  }

  fs.readFile(f, (e, d) => {
    if (e) {
      res.writeHead(404);
      return res.end('Not found');
    }

    res.writeHead(200, {
      'Content-Type':MIME[path.extname(f)] || 'application/octet-stream'
    });
    res.end(d);
  });
}).listen(PORT, '0.0.0.0', () => {
  console.log('BlockyVerse listening on 0.0.0.0:' + PORT);
  console.log('Owner account IDs: ' + (db.owners.join(', ') || '(none yet: sign up as owner1234 with OWNER_PASSWORD to create one)'));
});