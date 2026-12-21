// BlockyVerse account server with shared UGC marketplace
// Run: node server.js
// Node.js 16+ required.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 3000;
const DIR = __dirname;
const DATA = process.env.DATA_DIR ||
             process.env.RAILWAY_VOLUME_MOUNT_PATH ||
             path.join(DIR, 'data');

const SAVES = path.join(DATA, 'saves');
const UGC_MODELS = path.join(DATA, 'ugc-models');

const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '11242013';

fs.mkdirSync(SAVES, { recursive:true });
fs.mkdirSync(UGC_MODELS, { recursive:true });

const jf = f => path.join(DATA, f);

function readJSON(f, d) {
  try {
    return JSON.parse(fs.readFileSync(jf(f), 'utf8'));
  } catch (_) {
    return d;
  }
}

function writeJSON(f, v) {
  const t = jf(f) + '.tmp';
  fs.writeFileSync(t, JSON.stringify(v));
  fs.renameSync(t, jf(f));
}

const db = readJSON('accounts.json', {
  accounts:{},
  usedIds:[],
  owners:[],
  bannedInstalls:{}
});

const ugcCatalog = readJSON('ugc.json', []);
const ugcModels = readJSON('ugc-models.json', {});

if (!db.bannedInstalls) db.bannedInstalls = {};

const used = new Set(db.usedIds);

const names = new Map(
  Object.values(db.accounts).map(a => [
    a.name.toLowerCase(),
    a.id
  ])
);

(process.env.OWNER_IDS || '')
  .split(',')
  .map(s => s.trim())
  .filter(id => /^\d{10}$/.test(id))
  .forEach(id => {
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

const b64 = o =>
  Buffer.from(JSON.stringify(o)).toString('base64url');

const sign = p =>
  b64(p) + '.' +
  crypto.createHmac('sha256', secret)
    .update(b64(p))
    .digest('base64url');

function verify(tok) {
  const [a, s] = String(tok || '').split('.');
  if (!a || !s) return null;

  const good = crypto.createHmac('sha256', secret)
    .update(a)
    .digest('base64url');

  if (
    s.length !== good.length ||
    !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))
  ) return null;

  try {
    const p = JSON.parse(
      Buffer.from(a, 'base64url').toString()
    );

    return p.exp > Date.now() ? p : null;
  } catch (_) {
    return null;
  }
}

const hash = (pw, salt) =>
  crypto.scryptSync(pw, salt, 64).toString('hex');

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
  const now = Date.now();

  const a = (hits.get(ip) || [])
    .filter(t => now - t < 60000);

  a.push(now);
  hits.set(ip, a);

  return a.length > max;
}

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;

function body(req, max) {
  return new Promise((res, rej) => {
    let n = 0;
    let b = [];

    req.on('data', c => {
      n += c.length;

      if (n > max) {
        rej(new Error('too big'));
        req.destroy();
      } else {
        b.push(c);
      }
    });

    req.on('end', () => {
      try {
        res(JSON.parse(Buffer.concat(b).toString() || '{}'));
      } catch (e) {
        rej(e);
      }
    });
  });
}

function rawBody(req, max) {
  return new Promise((res, rej) => {
    let n = 0;
    let b = [];

    req.on('data', c => {
      n += c.length;

      if (n > max) {
        rej(new Error('too big'));
        req.destroy();
      } else {
        b.push(c);
      }
    });

    req.on('end', () => res(Buffer.concat(b)));
    req.on('error', rej);
  });
}

const send = (res, code, o) => {
  res.writeHead(code, {
    'Content-Type':'application/json',
    'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Headers':'Content-Type, Authorization',
    'Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'
  });

  res.end(JSON.stringify(o));
};

const sendAsset = (res, code, type, data) => {
  res.writeHead(code, {
    'Content-Type':type,
    'Cache-Control':'public, max-age=3600',
    'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Headers':'Content-Type, Authorization',
    'Access-Control-Allow-Methods':'GET,OPTIONS'
  });

  res.end(data);
};

const modelPath = (id, ext) =>
  path.join(UGC_MODELS, id + '.' + ext);

const authed = req => {
  const p = verify(
    (req.headers.authorization || '').replace(/^Bearer /, '')
  );

  return p && !p.o && db.accounts[p.id]
    ? db.accounts[p.id]
    : null;
};

const pub = a => ({
  id:a.id,
  name:a.name,
  owner:db.owners.includes(a.id)
});

const savePath = id =>
  path.join(SAVES, id + '.json');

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

  const url = new URL(req.url, 'http://x');
  const ip = req.socket.remoteAddress;

  if (req.method === 'OPTIONS')
    return send(res, 204, {});

  if (url.pathname.startsWith('/api/')) {

    try {

      const r = url.pathname;
      const m = req.method;

      // SERVER STATUS

      if (r === '/api/ping') {
        const onRailway = !!(
          process.env.RAILWAY_ENVIRONMENT ||
          process.env.RAILWAY_PROJECT_ID
        );

        const persistent = !onRailway ||
          !!(
            process.env.DATA_DIR ||
            process.env.RAILWAY_VOLUME_MOUNT_PATH
          );

        return send(res, 200, {
          ok:true,
          persistent
        });
      }

      // SHARED UGC MARKETPLACE

      if (r === '/api/ugc' && m === 'GET') {
        return send(res, 200, {
          items:ugcCatalog.slice(-200)
        });
      }

      // PUBLIC 3D ACCESSORY DOWNLOADS

      if (r.startsWith('/api/ugc-models/') && m === 'GET') {

        const id = decodeURIComponent(
          r.slice('/api/ugc-models/'.length)
        );

        const rec = ugcModels[id];

        if (
          !rec ||
          !/^[a-zA-Z0-9_-]{8,80}$/.test(id)
        ) {
          return send(res, 404, {
            error:'Model not found.'
          });
        }

        return fs.readFile(
          modelPath(id, rec.ext),
          (e, data) => {
            if (e) {
              return send(res, 404, {
                error:'Model file not found.'
              });
            }

            return sendAsset(
              res,
              200,
              rec.ext === 'glb'
                ? 'model/gltf-binary'
                : 'model/gltf+json',
              data
            );
          }
        );
      }

      // DEVICE BAN CHECK

      if (
        r === '/api/device-check' &&
        (m === 'GET' || m === 'POST')
      ) {

        let installId = url.searchParams.get('installId') || '';

        if (m === 'POST') {
          installId = String(
            (await body(req, 2048)).installId || ''
          );
        }

        const until = Number(
          db.bannedInstalls[installId] || 0
        );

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

        return send(res, 200, {
          ok:true,
          banned:false
        });
      }

      // OWNER BAN SYSTEM

      if (r === '/api/owner-ban' && m === 'POST') {

        const p = verify(
          (req.headers.authorization || '')
            .replace(/^Bearer /, '')
        );

        if (
          !p ||
          !p.o ||
          !db.owners.includes(p.id)
        ) {
          return send(res, 403, {
            error:'Owner permission required.'
          });
        }

        const b = await body(req, 4096);

        const name = String(b.name || '')
          .trim()
          .toLowerCase();

        const days = Math.max(
          1,
          Math.min(3650, Number(b.days) || 1)
        );

        const id = names.get(name);
        const a = id && db.accounts[id];

        if (!a) {
          return send(res, 404, {
            error:'Account not found.'
          });
        }

        a.banUntil = Date.now() + days * 864e5;
        a.banReason = 'BlockyVerse rules';
        a.banCount = Math.max(
          a.banCount || 0,
          Number(b.offense) || 1
        );

        (a.installIds || []).forEach(install => {
          db.bannedInstalls[install] = a.banUntil;
        });

        persist();

        return send(res, 200, {
          ok:true,
          until:a.banUntil
        });
      }

      // SIGNUP AND LOGIN

      if (
        m === 'POST' &&
        (r === '/api/signup' || r === '/api/login')
      ) {

        if (limited(ip)) {
          return send(res, 429, {
            error:'Too many attempts. Wait a minute.'
          });
        }

        const b = await body(req, 4096);

        const name = String(b.name || '').trim();
        const pw = String(b.password || '');
        const installId = String(b.installId || '').slice(0,80);

        if (
          Number(db.bannedInstalls[installId] || 0) >
          Date.now()
        ) {
          return send(res, 403, {
            banned:true,
            error:'This browser profile is blocked until the ban expires.'
          });
        }

        if (r === '/api/signup') {

          if (!NAME_RE.test(name)) {
            return send(res, 400, {
              error:'Username: 3-16 letters, numbers or underscores.'
            });
          }

          if (/^guest_/i.test(name)) {
            return send(res, 400, {
              error:'Names starting with guest_ are reserved for guests.'
            });
          }

          if (pw.length < 6 || pw.length > 100) {
            return send(res, 400, {
              error:'Password must be 6-100 characters.'
            });
          }

          const isOwnerName =
            name.toLowerCase() === 'owner1234';

          if (
            isOwnerName &&
            pw !== OWNER_PASSWORD
          ) {
            return send(res, 400, {
              error:'That username is reserved.'
            });
          }

          if (names.has(name.toLowerCase())) {
            return send(res, 400, {
              error:'That username is taken.'
            });
          }

          const id = newId();

          const salt = crypto.randomBytes(16).toString('hex');

          db.accounts[id] = {
            id,
            name,
            salt,
            hash:hash(pw, salt),
            createdAt:Date.now(),
            installIds:installId ? [installId] : []
          };

          names.set(name.toLowerCase(), id);

          if (
            isOwnerName &&
            !db.owners.includes(id)
          ) {
            db.owners.push(id);
          }

          persist();

          console.log(
            'new account',
            id,
            name,
            isOwnerName ? '(OWNER)' : ''
          );

          return send(res, 200, Object.assign(
            pub(db.accounts[id]),
            {
              token:sign({
                id,
                exp:Date.now() + 30 * 864e5
              })
            }
          ));
        }

        // LOGIN

        const a = db.accounts[
          names.get(name.toLowerCase())
        ];

        const ok = a && crypto.timingSafeEqual(
          Buffer.from(hash(pw, a.salt), 'hex'),
          Buffer.from(a.hash, 'hex')
        );

        if (!ok) {
          return send(res, 401, {
            error:'Wrong username or password.'
          });
        }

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

        if (
          installId &&
          !(a.installIds || []).includes(installId)
        ) {
          a.installIds = a.installIds || [];
          a.installIds.push(installId);
          persist();
        }

        let save = null;

        try {
          save = JSON.parse(
            fs.readFileSync(savePath(a.id), 'utf8')
          );
        } catch (_) {}

        return send(res, 200, Object.assign(
          pub(a),
          {
            token:sign({
              id:a.id,
              exp:Date.now() + 30 * 864e5
            }),
            save
          }
        ));
      }

      // OWNER CHECK

      if (r === '/api/owner-check' && m === 'GET') {

        const p = verify(
          url.searchParams.get('tok')
        );

        return send(res, 200, {
          ok:!!(
            p &&
            p.o &&
            p.id === url.searchParams.get('id') &&
            db.owners.includes(p.id)
          )
        });
      }

      // EVERYTHING BELOW REQUIRES LOGIN

      const a = authed(req);

      if (!a) {
        return send(res, 401, {
          error:'Please log in again.'
        });
      }

      // UPLOAD 3D UGC MODEL

      if (r === '/api/ugc-model' && m === 'POST') {

        const ext =
          url.searchParams.get('ext') === 'gltf'
            ? 'gltf'
            : 'glb';

        const data = await rawBody(
          req,
          12 * 1024 * 1024
        );

        if (!data.length) {
          return send(res, 400, {
            error:'The model file is empty.'
          });
        }

        if (ext === 'gltf') {

          let doc;

          try {
            doc = JSON.parse(data.toString('utf8'));
          } catch (_) {
            return send(res, 400, {
              error:'That .gltf file is not valid JSON.'
            });
          }

          const refs = [
            ...(doc.buffers || []),
            ...(doc.images || [])
          ]
            .map(x => x && x.uri)
            .filter(Boolean);

          if (
            refs.some(x => !String(x).startsWith('data:'))
          ) {
            return send(res, 400, {
              error:'For online publishing, a .gltf must be self-contained. Export it as .glb or embed its resources as data URLs.'
            });
          }
        }

        const id =
          'ugcmodel_' +
          crypto.randomBytes(12).toString('hex');

        fs.writeFileSync(
          modelPath(id, ext),
          data
        );

        ugcModels[id] = {
          ownerId:a.id,
          ext,
          size:data.length,
          createdAt:Date.now()
        };

        writeJSON('ugc-models.json', ugcModels);

        return send(res, 200, {
          ok:true,
          id,
          ext
        });
      }

      // DELETE YOUR OWN UPLOADED MODEL

      if (
        r.startsWith('/api/ugc-model/') &&
        m === 'DELETE'
      ) {

        const id = decodeURIComponent(
          r.slice('/api/ugc-model/'.length)
        );

        const rec = ugcModels[id];

        if (!rec || rec.ownerId !== a.id) {
          return send(res, 404, {
            error:'Model not found.'
          });
        }

        try {
          fs.unlinkSync(
            modelPath(id, rec.ext)
          );
        } catch (_) {}

        delete ugcModels[id];

        writeJSON('ugc-models.json', ugcModels);

        return send(res, 200, {
          ok:true
        });
      }

      // PUBLISH UGC TO SHARED MARKETPLACE

      if (r === '/api/ugc' && m === 'POST') {

        const b = await body(req, 500000);
        const src = b && b.item;

        if (!src || typeof src !== 'object') {
          return send(res, 400, {
            error:'Missing item details.'
          });
        }

        const name = String(src.name || '')
          .trim()
          .slice(0, 24);

        const cat = String(src.cat || '');

        if (name.length < 3) {
          return send(res, 400, {
            error:'Item names must be 3-24 characters.'
          });
        }

        if (
          !['shirt','pants','acc','hair'].includes(cat)
        ) {
          return send(res, 400, {
            error:'That item category is not supported.'
          });
        }

        if (
          ugcCatalog.filter(x => x.creatorId === a.id).length >= 100
        ) {
          return send(res, 429, {
            error:'You have reached the 100 published-item limit.'
          });
        }

        const color = v =>
          /^#[0-9a-fA-F]{6}$/.test(String(v || ''))
            ? String(v)
            : '#888888';

        const item = {
          id:'ugc_' + crypto.randomBytes(10).toString('hex'),
          cat,
          name,

          price:Math.max(
            0,
            Math.min(500, Math.floor(Number(src.price) || 0))
          ),

          icon:typeof src.icon === 'string'
            ? src.icon.slice(0, 12)
            : (
                cat === 'shirt' ? '👕' :
                cat === 'pants' ? '👖' :
                '🧩'
              ),

          color:color(src.color),
          stripe:color(src.stripe),
          accent:color(src.accent),

          ugc:true,
          creator:a.name,
          creatorId:a.id,
          createdAt:Date.now()
        };

        // CLOTHING IMAGE

        if (src.imgData != null) {

          const img = String(src.imgData);

          if (
            img.length > 280000 ||
            !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(img)
          ) {
            return send(res, 400, {
              error:'The clothing image is too large or is not a supported image.'
            });
          }

          item.imgData = img;

          item.imgMode =
            src.imgMode === 'template'
              ? 'template'
              : 'full';
        }

        // PREVIEW IMAGE

        if (src.thumb != null) {

          const thumb = String(src.thumb);

          if (
            thumb.length > 50000 ||
            !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(thumb)
          ) {
            return send(res, 400, {
              error:'The preview image is invalid.'
            });
          }

          item.thumb = thumb;
        }

        if (
          [
            'plaid',
            'camo',
            'denim',
            'checker',
            'jersey',
            'hoodie'
          ].includes(src.pat)
        ) {
          item.pat = src.pat;
        }

        // 3D ACCESSORY MODEL

        if (src.model) {

          const modelId = String(src.model);
          const model = ugcModels[modelId];

          if (
            !model ||
            model.ownerId !== a.id
          ) {
            return send(res, 400, {
              error:'Upload your model before publishing it.'
            });
          }

          item.model = modelId;
          item.modelExt = model.ext;

          item.ms = Math.max(
            0.05,
            Math.min(10, Number(src.ms) || 1)
          );

          item.my = Math.max(
            -2,
            Math.min(2, Number(src.my) || 0)
          );

          item.mz = Math.max(
            -2,
            Math.min(2, Number(src.mz) || 0)
          );

          item.mr = Number.isFinite(Number(src.mr))
            ? Number(src.mr)
            : 0;

        } else if (cat === 'acc') {

          return send(res, 400, {
            error:'Accessories need an uploaded 3D model.'
          });
        }

        // SAVE ITEM PERMANENTLY

        ugcCatalog.push(item);

        writeJSON('ugc.json', ugcCatalog);

        return send(res, 200, {
          ok:true,
          item
        });
      }

      // ACCOUNT INFORMATION

      if (r === '/api/me' && m === 'GET') {
        return send(res, 200, pub(a));
      }

      // OWNER TOKEN

      if (r === '/api/owner-token' && m === 'POST') {

        if (!db.owners.includes(a.id)) {
          return send(res, 403, {
            error:'Not an owner.'
          });
        }

        return send(res, 200, {
          tok:sign({
            id:a.id,
            o:1,
            exp:Date.now() + 24 * 36e5
          })
        });
      }

      // CHANGE USERNAME

      if (r === '/api/rename' && m === 'POST') {

        const n = String(
          (await body(req, 2048)).name || ''
        ).trim();

        if (
          !NAME_RE.test(n) ||
          /^guest_/i.test(n) ||
          n.toLowerCase() === 'owner1234'
        ) {
          return send(res, 400, {
            error:'That username is not allowed.'
          });
        }

        const cur = names.get(n.toLowerCase());

        if (cur && cur !== a.id) {
          return send(res, 400, {
            error:'That username is taken.'
          });
        }

        names.delete(a.name.toLowerCase());

        a.name = n;

        names.set(n.toLowerCase(), a.id);

        persist();

        return send(res, 200, pub(a));
      }

      // CLOUD SAVE

      if (r === '/api/save' && m === 'PUT') {

        const s = await body(req, 6e6);

        if (!s || typeof s !== 'object') {
          return send(res, 400, {
            error:'bad save'
          });
        }

        fs.writeFileSync(
          savePath(a.id),
          JSON.stringify(s)
        );

        return send(res, 200, {
          ok:true
        });
      }

      if (r === '/api/save' && m === 'GET') {

        let s = null;

        try {
          s = JSON.parse(
            fs.readFileSync(savePath(a.id), 'utf8')
          );
        } catch (_) {}

        return send(res, 200, {
          save:s
        });
      }

      return send(res, 404, {
        error:'not found'
      });

    } catch (e) {

      console.error('API error:', e);

      return send(res, 400, {
        error:'Bad request.'
      });
    }
  }

  // SERVE WEBSITE FILES

  let p = decodeURIComponent(url.pathname);

  if (p === '/') p = '/index.html';

  const f = path.normalize(
    path.join(DIR, p)
  );

  if (
    !f.startsWith(DIR + path.sep) ||
    f.startsWith(DATA) ||
    /server\.js$/.test(f)
  ) {
    res.writeHead(404);
    return res.end();
  }

  fs.readFile(f, (e, d) => {

    if (e) {
      res.writeHead(404);
      return res.end('Not found');
    }

    res.writeHead(200, {
      'Content-Type':
        MIME[path.extname(f)] ||
        'application/octet-stream'
    });

    res.end(d);
  });

}).listen(PORT, () => {

  console.log(
    'BlockyVerse running at http://localhost:' + PORT
  );

  console.log(
    'Owner account IDs: ' +
    (db.owners.join(', ') || '(none yet)')
  );

});