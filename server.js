// BlockyVerse account server: no dependencies, just Node 16+.
// Run: node server.js
// PORT (set by Railway; defaults to 3000 for local use only)
// Owner is decided by account ID, not a password: 4923515948 is always an owner.
// DATA_DIR=/data (optional: path of a persistent volume)
// OWNER_IDS=1234567890,... (optional extra owner IDs)

const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = +process.env.PORT || 3000, DIR = __dirname;
// Accounts are stored in DATA. On Railway/Render/Fly the normal disk is wiped on every deploy, so attach a Volume and point DATA_DIR at it (Railway sets RAILWAY_VOLUME_MOUNT_PATH for you).
const VOL = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
const DATA = VOL ? path.resolve(VOL) : path.join(DIR, 'data'), SAVES = path.join(DATA, 'saves');
const HOSTED = !!(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID || process.env.RENDER || process.env.FLY_APP_NAME || process.env.DYNO);
const PERSISTENT = !!VOL || !HOSTED;
const OWNER_ID = '7983600987';

fs.mkdirSync(SAVES, { recursive:true });

const jf = f => path.join(DATA, f);
function readJSON(f, d) {
  for (const x of [f, f + '.bak']) { try { return JSON.parse(fs.readFileSync(jf(x), 'utf8')); } catch (_) {} }   // falls back to the last backup if the main file is damaged
  return d;
}
function writeJSON(f, v) {
  const t = jf(f) + '.tmp';
  fs.writeFileSync(t, JSON.stringify(v));
  try { if (fs.existsSync(jf(f))) fs.copyFileSync(jf(f), jf(f) + '.bak'); } catch (_) {}
  fs.renameSync(t, jf(f));
}

const db = readJSON('accounts.json', { accounts:{}, usedIds:[], owners:[], bannedInstalls:{} });
if (!db.bannedInstalls) db.bannedInstalls = {};

const used = new Set(db.usedIds);
const names = new Map(Object.values(db.accounts).map(a => [a.name.toLowerCase(), a.id]));

db.owners = [];   // owners come only from OWNER_ID / OWNER_IDS, so a replaced ID loses owner status
[OWNER_ID].concat((process.env.OWNER_IDS || '').split(',')).map(s => s.trim()).filter(id => /^\d{10}$/.test(id)).forEach(id => {
  if (!db.owners.includes(id)) db.owners.push(id);
});

// ---- Published games: shared by everyone, kept in DATA/games.json ----
const gamesDb = readJSON('games.json', {});
const saveGames = () => writeJSON('games.json', gamesDb);
const scrub = (v, d) => {
  if (d > 8) return null;
  if (typeof v === 'string') return v.replace(/[<>]/g, '').slice(0, 300000);
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (typeof v === 'boolean' || v === null) return v;
  if (Array.isArray(v)) return v.slice(0, 5000).map(x => scrub(x, d + 1));
  if (typeof v === 'object') { const o = {}; Object.keys(v).slice(0, 200).forEach(k => { if (/^[\w-]{1,40}$/.test(k) && k !== '__proto__') o[k] = scrub(v[k], d + 1); }); return o; }
  return null;
};
const cleanGame = (g, owner) => {
  const o = scrub(g, 0); if (!o || typeof o.id !== 'string' || !/^[\w-]{3,40}$/.test(o.id)) return null;
  o.title = String(o.title || '').trim().slice(0, 24); if (o.title.length < 3) return null;
  o.desc = String(o.desc || '').slice(0, 300); o.icon = String(o.icon || '🧱').slice(0, 4);
  if (!/^linear-gradient\(135deg,#[0-9a-fA-F]{3,8}(,\s*#[0-9a-fA-F]{3,8}){1,3}\)$/.test(String(o.bg || '').replace(/\s+/g, ''))) o.bg = 'linear-gradient(135deg,#7c3aed,#22d3ee)';
  o.cur = ['Stars', 'Cash', 'Gems'].includes(o.cur) ? o.cur : 'Stars';
  o.custom = true; o.ownerId = owner.id; o.ownerName = owner.name; delete o.test;
  return o;
};

const persist = () => {
  db.usedIds = [...used];
  writeJSON('accounts.json', db);
};

process.on('SIGTERM', () => { try { persist(); } catch (_) {} process.exit(0); });
process.on('SIGINT', () => { try { persist(); } catch (_) {} process.exit(0); });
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
  return p && !p.t && db.accounts[p.id] ? db.accounts[p.id] : null;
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
  const url = new URL(req.url, 'http://x'), ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;

  if (req.method === 'OPTIONS') return send(res, 204, {});

  if (url.pathname.startsWith('/api/')) {
    try {
      const r = url.pathname, m = req.method;

      if (r === '/api/ping') return send(res, 200, { ok:true, persistent:PERSISTENT, accounts:Object.keys(db.accounts).length });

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

      if (r === '/api/owner-login' && m === 'POST') {   // lets an owner sign in from the ban screen (a banned browser profile cannot use the normal login)
        if (limited(ip)) return send(res, 429, { error:'Too many attempts. Wait a minute.' });
        const b = await body(req, 4096), a = db.accounts[names.get(String(b.name || '').trim().toLowerCase())];
        const ok = a && crypto.timingSafeEqual(Buffer.from(hash(String(b.password || ''), a.salt), 'hex'), Buffer.from(a.hash, 'hex'));
        if (!ok || !db.owners.includes(a.id)) return send(res, 403, { error:'Owner login failed.' });
        return send(res, 200, { ok:true, id:a.id, name:a.name, token:sign({ id:a.id, exp:Date.now() + 2 * 36e5 }) });
      }

      if (r.startsWith('/api/owner-') && r !== '/api/owner-check' && r !== '/api/owner-token' && r !== '/api/owner-login') {
        const oa = authed(req);
        if (!oa || !db.owners.includes(oa.id)) return send(res, 403, { error:'Owner permission required.' });
        if (r === '/api/owner-bans' && m === 'GET') return send(res, 200, { ok:true, bans:Object.values(db.accounts).filter(x => x.banCount).map(x => ({ id:x.id, name:x.name, n:x.banCount, until:x.banUntil || 0 })) });
        if (r === '/api/owner-search' && m === 'GET') {   // q = part of a username; empty q = recently banned accounts
          const q = String(url.searchParams.get('q') || '').trim().toLowerCase(), now = Date.now();
          const row = x => ({ id:x.id, name:x.name, banned:!!(x.banUntil && x.banUntil > now), until:x.banUntil || 0, n:x.banCount || 0, at:x.bannedAt || 0 });
          const all = Object.values(db.accounts);
          const list = q ? all.filter(x => x.name.toLowerCase().includes(q) || x.id.includes(q)).slice(0, 40) : all.filter(x => x.banCount).sort((x, y) => (y.bannedAt || y.banUntil || 0) - (x.bannedAt || x.banUntil || 0)).slice(0, 30);
          return send(res, 200, { ok:true, recent:!q, accounts:list.map(row) });
        }
        const b = await body(req, 4096);
        if (r === '/api/owner-pardon' && m === 'POST') {
          const a = db.accounts[String(b.id || '')]; if (!a) return send(res, 404, { error:'Account not found.' });
          a.banUntil = 0; (a.installIds || []).forEach(x => { delete db.bannedInstalls[x]; }); persist();   // offense count is kept, so the next ban still doubles
          return send(res, 200, { ok:true });
        }
        if (r === '/api/owner-ban' && m === 'POST') {
          // The target is an account ID, proven by that player's own ID token (bound to their peer id), so a name or a copied token cannot hit the wrong account.
          const t = verify(b.tok), a = t && t.t === 'id' && t.pid === String(b.pid || '') && db.accounts[t.id];
          if (!a) return send(res, 404, { error:'That player has no verified account (guest, or already left).' });
          if (db.owners.includes(a.id)) return send(res, 400, { error:'Owners cannot be banned.' });
          a.banCount = (a.banCount || 0) + 1; a.banUntil = Date.now() + 864e5 * Math.pow(2, Math.min(a.banCount, 30) - 1); a.banReason = 'BlockyVerse rules'; a.bannedAt = Date.now();   // 1, 2, 4, 8, 16 ... days
          (a.installIds || []).forEach(x => { db.bannedInstalls[x] = a.banUntil; });
          persist(); console.log('ban', a.id, a.name, 'offense', a.banCount);
          return send(res, 200, { ok:true, id:a.id, name:a.name, n:a.banCount, until:a.banUntil });
        }
        return send(res, 404, { error:'not found' });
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

          if (isOwnerName) {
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

        if (!a) return send(res, 401, { error:'No account called "' + name.slice(0, 16) + '" exists on this server.' + (PERSISTENT ? '' : ' (This host wipes its disk on redeploy, so accounts may have been erased. See the warning on the login screen.)'), noAccount:true });
        if (!ok) return send(res, 401, { error:'Wrong password for that username.' });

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
          ok:!!(p && p.t === 'ownpub' && p.id === url.searchParams.get('id') && p.pid === url.searchParams.get('pid') && db.owners.includes(p.id))
        });
      }

      if (r === '/api/ice' && m === 'GET') {   // TURN relay credentials (Metered.ca) so private servers work across strict networks
        const tu = process.env.METERED_USERNAME, tp = process.env.METERED_PASSWORD;
        if (tu && tp) return send(res, 200, { iceServers:[
          { urls:'stun:stun.relay.metered.ca:80' },
          { urls:['turn:global.relay.metered.ca:80', 'turn:global.relay.metered.ca:80?transport=tcp', 'turn:global.relay.metered.ca:443', 'turns:global.relay.metered.ca:443?transport=tcp'], username:tu, credential:tp }
        ] });
        const dom = process.env.METERED_DOMAIN, key = process.env.METERED_API_KEY;
        if (!dom || !key || !/^[\w.-]+$/.test(dom)) return send(res, 200, { iceServers:[] });
        try {
          const rr = await fetch('https://' + dom + '/api/v1/turn/credentials?apiKey=' + encodeURIComponent(key));
          const list = await rr.json();
          return send(res, 200, { iceServers:Array.isArray(list) ? list : [] });
        } catch (_) { return send(res, 200, { iceServers:[] }); }
      }

      if (r === '/api/games' && m === 'GET') return send(res, 200, { games:Object.values(gamesDb) });

      const a = authed(req);

      if (!a) return send(res, 401, { error:'Please log in again.' });

      if (a.banUntil && a.banUntil > Date.now() && !db.owners.includes(a.id)) return send(res, 403, { banned:true, until:a.banUntil, error:'This account is banned until the ban expires.' });

      if (r === '/api/me' && m === 'GET') return send(res, 200, pub(a));

      if (r === '/api/id-token' && m === 'POST') {      // proves "this peer id is account <id>" to the owner when they need to ban or report someone
        const pid = String((await body(req, 1024)).pid || ''); if (!/^[\w-]{4,80}$/.test(pid)) return send(res, 400, { error:'bad peer id' });
        return send(res, 200, { tok:sign({ id:a.id, t:'id', pid, exp:Date.now() + 24 * 36e5 }) });
      }

      if (r === '/api/owner-token' && m === 'POST') {
        if (!db.owners.includes(a.id)) return send(res, 403, { error:'Not an owner.' });

        const pid = String((await body(req, 1024)).pid || ''); if (!/^[\w-]{4,80}$/.test(pid)) return send(res, 400, { error:'bad peer id' });
        return send(res, 200, { tok:sign({ id:a.id, t:'ownpub', pid, exp:Date.now() + 24 * 36e5 }) });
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

      if (r === '/api/games' && m === 'PUT') {
        const g = cleanGame((await body(req, 2e6)).game, a); if (!g) return send(res, 400, { error:'Invalid game.' });
        const cur = gamesDb[g.id]; if (cur && cur.ownerId !== a.id && !db.owners.includes(a.id)) return send(res, 403, { error:'That game belongs to someone else.' });
        if (cur) { g.ownerId = cur.ownerId; g.ownerName = cur.ownerName; }
        if (!cur && Object.values(gamesDb).filter(x => x.ownerId === a.id).length >= 50) return send(res, 400, { error:'You can publish up to 50 games.' });
        gamesDb[g.id] = g; saveGames(); return send(res, 200, { ok:true, game:g });
      }

      if (r === '/api/games-delete' && m === 'POST') {
        const id = String((await body(req, 1024)).id || ''), cur = gamesDb[id];
        if (!cur) return send(res, 200, { ok:true });
        if (cur.ownerId !== a.id && !db.owners.includes(a.id)) return send(res, 403, { error:'Only the game owner or the site owner can delete this.' });
        delete gamesDb[id]; saveGames(); return send(res, 200, { ok:true });
      }

      if (r === '/api/save' && m === 'PUT') {
        const s = await body(req, 6e6);

        if (!s || typeof s !== 'object') return send(res, 400, { error:'bad save' });

        const sp = savePath(a.id); fs.writeFileSync(sp + '.tmp', JSON.stringify(s)); fs.renameSync(sp + '.tmp', sp);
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
  console.log('Owner account IDs: ' + (db.owners.join(', ') || '(none)'));
  console.log('Data folder: ' + DATA + ' (' + Object.keys(db.accounts).length + ' accounts loaded)');
  if (!PERSISTENT) console.log('WARNING: this host wipes its disk on deploy. Attach a volume and set DATA_DIR to its mount path, or accounts will be lost.');
});
