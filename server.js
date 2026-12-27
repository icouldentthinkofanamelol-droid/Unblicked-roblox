// BlockyVerse account server with automatic moderation and shared UGC
// Run: node server.js

const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const PORT = +process.env.PORT || 3000;
const DIR = __dirname;
const DATA = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(DIR, 'data');
const SAVES = path.join(DATA, 'saves');
const UGC_MODELS = path.join(DATA, 'ugc-models');
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '';
// Set OWNER_NAMES to a comma-separated list of usernames to decide owners by name instead of by
// stored account ID. This overrides the legacy OWNER_IDS / db.owners list entirely, so moving the
// owner panel to a different account is just changing this one Railway variable.
const OWNER_NAMES = (process.env.OWNER_NAMES || 'UniBlocked').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const OWNER_IDS_LIVE = (process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(id => /^\d{10}$/.test(id));
// Priority: OWNER_IDS (exact account id match) > OWNER_NAMES > the legacy, append-only db.owners list.
// Using OWNER_IDS or OWNER_NAMES means ownership is decided fresh from this variable every time, so
// moving the owner panel to a different account is just changing the variable and redeploying -
// nothing stale is left over from an old owner.
function isOwnerAccount(account) {
  if (!account) return false;
  if (OWNER_IDS_LIVE.length) return OWNER_IDS_LIVE.includes(account.id);
  if (OWNER_NAMES.length) return OWNER_NAMES.includes(String(account.name || '').toLowerCase());
  return db.owners.includes(account.id);
}
function isOwnerId(id) { return isOwnerAccount(db.accounts[id]); }

fs.mkdirSync(SAVES, { recursive:true });
fs.mkdirSync(UGC_MODELS, { recursive:true });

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

const db = readJSON('accounts.json', {
  accounts:{}, usedIds:[], owners:[], bannedInstalls:{}
});

// Turns a saved list in an unexpected shape back into an array, keeping a copy of the original.
function readList(f) {
  const v = readJSON(f, []);
  if (Array.isArray(v)) return v;
  try { fs.copyFileSync(jf(f), jf(f) + '.backup-' + Date.now()); } catch (_) {}
  const inner = v && (v.games || v.items || v);
  const list = Object.values(inner || {}).filter(x => x && typeof x === 'object' && x.id);
  console.warn('Repaired ' + f + ': kept ' + list.length + ' entries');
  return list;
}

const ugcCatalog = readList('ugc.json');
const ugcModels = readJSON('ugc-models.json', {});
const gameCatalog = readList('games.json');
const MODERATION_KEY = process.env.OPENAI_API_KEY || '';

const DEFAULT_BLOCKED_TERMS = [
  'fuck','shit','bitch','asshole','bastard',
  'dick','piss','crap','motherfucker'
];

let moderationTerms = (() => {
  try {
    return JSON.parse(fs.readFileSync(
      path.join(DIR, 'moderation-terms.json'), 'utf8'
    ));
  } catch (_) {
    return { terms:DEFAULT_BLOCKED_TERMS };
  }
})();

if (!moderationTerms || !Array.isArray(moderationTerms.terms))
  moderationTerms = { terms:DEFAULT_BLOCKED_TERMS };

if (!db.bannedInstalls) db.bannedInstalls = {};

const used = new Set(db.usedIds);

const names = new Map(
  Object.values(db.accounts).map(a => [
    a.name.toLowerCase(), a.id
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
  const a = (hits.get(ip) || []).filter(t => now - t < 60000);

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
    let n = 0, b = [];

    req.on('data', c => {
      n += c.length;

      if (n > max) {
        rej(new Error('too big'));
        req.destroy();
      } else b.push(c);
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

  const a = p && !p.o && db.accounts[p.id];
  // logins made before a password reset stop working
  return a && !(a.resetAt && p.exp - 30 * 864e5 < a.resetAt) ? a : null;
};

const pub = a => ({
  id:a.id,
  name:a.name,
  owner:isOwnerAccount(a)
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
  '.webp':'image/webp',
  '.glb':'model/gltf-binary',
  '.gltf':'model/gltf+json',
  '.svg':'image/svg+xml'
};

const DAY_MS = 86400000;
const gamePath = () => path.join(DATA, 'games.json');
const persistGames = () => writeJSON('games.json', gameCatalog);
const persistUgc = () => writeJSON('ugc.json', ugcCatalog);
const persistModels = () => writeJSON('ugc-models.json', ugcModels);

for (const [id, rec] of Object.entries(ugcModels)) {
  if (!rec.approved && Date.now() - Number(rec.createdAt || 0) > DAY_MS) {
    try { fs.unlinkSync(modelPath(id, rec.ext)); } catch (_) {}
    delete ugcModels[id];
  }
}

function plainText(value, max = 500) {
  return String(value == null ? '' : value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeForModeration(value) {
  return String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[аА]/g, 'a')
    .replace(/[еЕ]/g, 'e')
    .replace(/[оО]/g, 'o')
    .replace(/[рР]/g, 'p')
    .replace(/[сС]/g, 'c')
    .replace(/[хХ]/g, 'x')
    .replace(/[уУ]/g, 'y')
    .replace(/[іІ]/g, 'i')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/\$/g, 's')
    .replace(/@/g, 'a');
}

function localBlockedTerm(text) {
  const normalized = normalizeForModeration(text);
  const terms = (moderationTerms.terms || [])
    .filter(x => typeof x === 'string' && x.trim().length >= 3);

  for (const raw of terms) {
    const term = normalizeForModeration(raw).replace(/[^a-z0-9]/g, '');
    if (!term) continue;

    const spaced = term.split('').map(ch =>
      ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    ).join('[^a-z0-9]*');

    const re = new RegExp(
      '(^|[^a-z0-9])' + spaced + '($|[^a-z0-9])',
      'i'
    );

    if (re.test(normalized)) return raw;
  }

  return null;
}

const MODERATION_TEXT_KEYS = new Set([
  'title','name','desc','description','text','label','caption',
  'creator','author','alt','message','grp','groupname',
  'displayname','objectname','icon'
]);

function collectText(
  value, out = [], depth = 0, parentKey = '',
  inExtras = false, state = { chars:0 }
) {
  if (depth > 20 || value == null) return out;

  if (typeof value === 'string') {
    if (
      (MODERATION_TEXT_KEYS.has(parentKey.toLowerCase()) || inExtras) &&
      !value.startsWith('data:')
    ) {
      const piece = value.slice(0, 4000);
      state.chars += piece.length;

      if (state.chars > 100000)
        throw new Error(
          'This upload contains too much text to review safely. Reduce the amount of text and try again.'
        );

      if (piece.trim()) out.push(piece);
    }
  } else if (Array.isArray(value)) {
    for (const item of value)
      collectText(item, out, depth + 1, parentKey, inExtras, state);
  } else if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      const k = key.toLowerCase();

      if ([
        'imgdata','thumb','buffer','uri',
        'mimetype','byteoffset','bytlength'
      ].includes(k)) continue;

      collectText(
        item, out, depth + 1, key,
        inExtras || k === 'extras', state
      );
    }
  }

  return out;
}

function dataUriImage(buffer, mime = 'image/png') {
  if (!buffer || !buffer.length || buffer.length > 8 * 1024 * 1024)
    return null;

  if (!/^image\/(png|jpeg|webp)$/i.test(mime))
    return null;

  return `data:${mime};base64,${buffer.toString('base64')}`;
}

function parseDataImage(uri) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
    String(uri || '')
  );

  if (!m) return null;

  const b = Buffer.from(m[2], 'base64');

  if (!b.length || b.length > 8 * 1024 * 1024)
    return null;

  return `data:${m[1].toLowerCase()};base64,${b.toString('base64')}`;
}

function extractModelPayload(data, ext) {
  let doc = null, bin = null;

  if (ext === 'gltf') {
    doc = JSON.parse(data.toString('utf8'));
  } else {
    if (
      data.length < 20 ||
      data.readUInt32LE(0) !== 0x46546c67 ||
      data.readUInt32LE(4) !== 2
    ) throw new Error('Invalid GLB model.');

    const total = data.readUInt32LE(8);

    if (total > data.length || total < 20)
      throw new Error('Invalid GLB length.');

    let pos = 12;

    while (pos + 8 <= total) {
      const len = data.readUInt32LE(pos);
      const type = data.readUInt32LE(pos + 4);
      pos += 8;

      if (len > total - pos)
        throw new Error('Invalid GLB chunk.');

      const chunk = data.subarray(pos, pos + len);

      if (type === 0x4e4f534a)
        doc = JSON.parse(chunk.toString('utf8').replace(/[\u0000\s]+$/g, ''));
      else if (type === 0x004e4942)
        bin = chunk;

      pos += len;
    }
  }

  if (!doc || typeof doc !== 'object')
    throw new Error('The model has no valid glTF document.');

  const externalRefs = [
    ...(doc.buffers || []),
    ...(doc.images || [])
  ]
    .map(x => x && x.uri)
    .filter(Boolean)
    .filter(uri => !String(uri).startsWith('data:'));

  if (externalRefs.length)
    throw new Error(
      'This model links to external files. Export it as a self-contained .glb before uploading.'
    );

  const texts = collectText(doc).join('\n');
  const images = [];

  for (const im of (doc.images || []).slice(0, 4)) {
    if (im.uri && String(im.uri).startsWith('data:image/')) {
      const parsed = parseDataImage(im.uri);

      if (parsed && Buffer.byteLength(parsed) <= 2 * 1024 * 1024)
        images.push(parsed);
    } else if (Number.isInteger(im.bufferView) && bin) {
      const view = (doc.bufferViews || [])[im.bufferView];

      if (!view || view.buffer !== 0) continue;

      const start = Number(view.byteOffset || 0);
      const len = Number(view.byteLength || 0);

      if (
        start >= 0 && len > 0 &&
        len <= 8 * 1024 * 1024 &&
        start + len <= bin.length
      ) {
        const uri = dataUriImage(
          bin.subarray(start, start + len),
          im.mimeType || 'image/png'
        );

        if (uri && Buffer.byteLength(uri) <= 2 * 1024 * 1024)
          images.push(uri);
      }
    }
  }

  return { doc, text:texts, images };
}

function httpsJson(hostname, pathName, payload, headers = {}) {
  return new Promise((resolve, reject) => {
    const bytes = Buffer.from(JSON.stringify(payload));

    const req = https.request({
      hostname,
      path:pathName,
      method:'POST',
      headers:Object.assign({
        'Authorization':'Bearer ' + MODERATION_KEY,
        'Content-Type':'application/json',
        'Content-Length':bytes.length
      }, headers),
      timeout:25000
    }, res => {
      const chunks = [];

      res.on('data', c => chunks.push(c));

      res.on('end', () => {
        let parsed = {};

        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch (_) {}

        if (res.statusCode < 200 || res.statusCode >= 300)
          return reject(new Error(
            (parsed.error && parsed.error.message) ||
            'Moderation service returned an error.'
          ));

        resolve(parsed);
      });
    });

    req.on('timeout', () =>
      req.destroy(new Error('Moderation service timed out.'))
    );

    req.on('error', reject);
    req.end(bytes);
  });
}

// scores from the AI: at or above BLOCK is rejected, between UNSURE and BLOCK goes to the owner
const UNSURE = 0.25, BLOCK = 0.75;
function judge(first) {
  const s = first.category_scores || {}, top = Object.keys(s).sort((x, y) => s[y] - s[x])[0], score = s[top] || 0;
  // anything sexual involving minors is blocked outright and never stored or shown to anyone
  const never = (first.categories || {})['sexual/minors'] || (s['sexual/minors'] || 0) >= 0.05;
  return { block:!!never || score >= BLOCK || (!!first.flagged && !top), unsure:score >= UNSURE || !!first.flagged, why:top + ' ' + Math.round(score * 100) + '%' };
}

// uploads waiting for the owner
const reviews = () => readJSON('reviews.json', []);
function holdForReview(res, account, route, method, data, kind, title, why) {
  let list = reviews().filter(x => !(x.accountId === account.id && x.route === route && x.title === title));
  if (list.length >= 100 || list.filter(x => x.accountId === account.id).length >= 5)
    return send(res, 429, { error:'Too many uploads are waiting for review. Try again later.' });
  list.push({ id:crypto.randomBytes(10).toString('hex'), accountId:account.id, route, method, body:data, kind, title:String(title || 'Untitled').slice(0, 60), why, at:Date.now() });
  writeJSON('reviews.json', list);
  return send(res, 409, { error:'This upload needs a quick check. It was sent to the owner and will publish if accepted.', pending:true });
}
// runs the original publish request again, as the uploader, after the owner accepts it
const replay = item => new Promise(done => {
  const req = require('stream').Readable.from([Buffer.from(JSON.stringify(item.body))]);
  Object.assign(req, { method:item.method, url:item.route, headers:{ 'content-type':'application/json' }, socket:{ remoteAddress:'review-' + item.id }, replayAccount:db.accounts[item.accountId] });
  let status = 200;
  const res = { approved:true, headersSent:false, setHeader() {}, writeHead(c) { status = c; return res; }, end(d) { done({ status, text:String(d || '') }); } };
  server.emit('request', req, res);
});

async function checkedModeration(res, text, images = []) {
  if (res.approved) return { flagged:false, categories:{} };
  try {
    return await runModeration(text, images);
  } catch (e) {
    send(res, 503, {
      error:e.message ||
        'Automatic moderation is temporarily unavailable. Try again later.',
      moderationUnavailable:true
    });

    return null;
  }
}

async function runModeration(text, images = []) {
  const fullText = String(text || '');
  const hit = localBlockedTerm(fullText);

  if (hit) return { flagged:true, source:'word-filter' };

  if (!MODERATION_KEY)
    throw new Error(
      'Automatic moderation is not configured. The site owner must add OPENAI_API_KEY to the server environment before publishing UGC or games.'
    );

  const chunks = [];

  for (let i = 0; i < fullText.length; i += 10000)
    chunks.push(fullText.slice(i, i + 10000));

  if (!chunks.length)
    chunks.push(
      'Check this user-uploaded game or avatar asset for policy violations.'
    );

  // Send only one image in each request.
  // If the original clothing image exists, its duplicate thumbnail
  // is not sent as a second image.
  const moderationImages = (Array.isArray(images) ? images : [])
    .filter(url =>
      typeof url === 'string' &&
      /^data:image\//i.test(url)
    )
    .slice(0, 1);

  let unsure = null;
  for (let i = 0; i < chunks.length; i++) {
    const input = moderationImages.length && i === 0
      ? [
          { type:'text', text:chunks[i] },
          {
            type:'image_url',
            image_url:{ url:moderationImages[0] }
          }
        ]
      : chunks[i];

    const result = await httpsJson(
      'api.openai.com',
      '/v1/moderations',
      {
        model:'omni-moderation-latest',
        input
      }
    );

    const first = result && result.results && result.results[0];

    if (!first)
      throw new Error(
        'Moderation service returned an incomplete result.'
      );

    const verdict = judge(first);
    if (verdict.block)
      return {
        flagged:true,
        categories:first.categories || {}
      };
    if (verdict.unsure) unsure = verdict.why;
  }

  return { flagged:false, categories:{}, unsure };
}

function applyModerationStrike(account, source) {
  const now = Date.now();

  account.moderationStrikes = (
    account.moderationStrikes || []
  ).filter(t => Number(t) > now - 7 * DAY_MS);

  account.moderationStrikes.push(now);

  const strikes = account.moderationStrikes.length;
  let banned = false;

  if (strikes >= 3) {
    account.banUntil = now + DAY_MS;
    account.banReason = 'Repeated inappropriate uploads';

    for (const installId of (account.installIds || []))
      db.bannedInstalls[installId] = account.banUntil;

    banned = true;
  }

  db.moderationEvents = db.moderationEvents || [];

  db.moderationEvents.push({
    accountId:account.id,
    source,
    at:now,
    strikes,
    banned
  });

  db.moderationEvents = db.moderationEvents.slice(-500);

  persist();

  return {
    strikes,
    banned,
    until:account.banUntil || 0
  };
}

function moderationReject(res, account, source) {
  const strike = applyModerationStrike(account, source);

  const message = strike.banned
    ? 'Your account has been suspended for 1 day after repeated inappropriate uploads.'
    : `This upload was blocked by automatic moderation. Strike ${strike.strikes} of 3. Three violations within 7 days result in a 1-day website ban.`;

  return send(res, strike.banned ? 403 : 400, {
    error:message,
    moderationRejected:true,
    strikes:strike.strikes,
    banned:strike.banned,
    until:strike.until
  });
}

function clampNum(n, min, max, fallback) {
  const v = Number(n);

  return Number.isFinite(v)
    ? Math.max(min, Math.min(max, v))
    : fallback;
}

const GAME_THEMES = {
  obby:['#2563eb','#22d3ee'],
  tycoon:['#16a34a','#bef264'],
  classic:['#4a90d9','#d6ecff'],
  survival:['#b91c1c','#fb923c'],
  tower:['#1e1b4b','#f59e8b'],
  laser:['#6d28d9','#ec4899'],
  disco:['#7c1d6f','#06b6d4'],
  flood:['#2b8cff','#bfe6ff'],
  coins:['#eab308','#fef3c7'],
  town:['#58a04a','#cfe9ff'],
  speedrun:['#0d9488','#facc15']
};

function sanitizeGame(src, account) {
  const theme = GAME_THEMES[src.theme]
    ? src.theme
    : 'obby';

  const bg =
    `linear-gradient(135deg,${GAME_THEMES[theme][0]},${GAME_THEMES[theme][1]})`;

  const parts =
    src.data && Array.isArray(src.data.parts)
      ? src.data.parts.slice(0, 3000).map(p => {
          const triplet = (v, d) =>
            Array.isArray(v) &&
            v.length === 3 &&
            v.every(x => Number.isFinite(Number(x)))
              ? v.map(x => clampNum(x, -5000, 5000, 0))
              : d;

          const o = {
            id:plainText(p.id, 24).replace(/[^\w-]/g, ''),
            name:plainText(p.name, 24) || 'Part',
            shape:['block','cyl','sphere','wedge','cone'].includes(p.shape)
              ? p.shape
              : 'block',
            p:triplet(p.p,[0,0,0]),
            s:triplet(p.s,[4,1,4]).map(x =>
              clampNum(Math.abs(x),.1,1024,1)
            ),
            r:triplet(p.r,[0,0,0]),
            color:/^#[0-9a-f]{6}$/i.test(String(p.color || ''))
              ? p.color
              : '#a3a2a5',
            mat:plainText(p.mat,20),
            beh:plainText(p.beh,24),
            collide:p.collide !== false,
            transp:clampNum(p.transp,0,.95,0),
            grp:plainText(p.grp,20),
            gid:plainText(p.gid,14),
            tp:plainText(p.tp,24)
          };

          if (p.kind === 'upload') {
            o.kind = 'upload';
            o.model = plainText(p.model,80);
          }

          return o;
        })
      : undefined;

  const id =
    plainText(src.id, 48)
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0,48) ||
    ('game_' + crypto.randomBytes(8).toString('hex'));

  const out = {
    id,
    custom:true,
    studio:!!src.studio,
    moderationVersion:1,
    title:plainText(src.title, 30),
    theme,
    cur:['Stars','Cash','Gems'].includes(src.cur)
      ? src.cur
      : 'Stars',
    icon:plainText(src.icon || '🧱', 8),
    bg,
    desc:plainText(src.desc, 1000),
    ownerId:account.id,
    ownerName:account.name,
    createdAt:(gameCatalog.find(g => g.id === id) || {}).createdAt || Date.now(),
    updatedAt:Date.now()
  };

  if (parts) out.data = { parts };
  // scripts, lighting and animations (players run scripts in a sandbox)
  const fx = src.data && src.data.fx;
  if (out.data && fx && typeof fx === 'object' && JSON.stringify(fx).length < 200000) out.data.fx = fx;

  if (src.count != null)
    out.count = clampNum(src.count, 4, 15, 8);

  if (src.gap != null)
    out.gap = clampNum(src.gap, 5, 30, 11);

  if (src.mat != null)
    out.mat = plainText(src.mat, 20);

  out.walk = clampNum(src.walk, 4, 60, 11);
  out.jump = clampNum(src.jump, 4, 45, 14.5);
  out.grav = clampNum(src.grav, 10, 80, 34);

  return out;
}

const relay = require('./relay')({ send, body });
const extras = require('./extras')({ db, body, send, readJSON, writeJSON, savePath, ugc:ugcCatalog, dir:DIR, isOwnerId });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ip = req.socket.remoteAddress;

  if (req.method === 'OPTIONS')
    return send(res, 204, {});

  if (url.pathname.startsWith('/api/')) {
    try {
      const r = url.pathname;
      if (await relay(req, res, url, authed, isOwnerId)) return;
      const m = req.method;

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
          persistent,
          moderationConfigured:!!MODERATION_KEY
        });
      }

      if (r === '/api/games' && m === 'GET')
        return send(res, 200, {
          games:gameCatalog
            .filter(g => g && g.moderationVersion === 1)
            .slice(-200)
        });

      if (r === '/api/ugc' && m === 'GET')
        return send(res, 200, {
          items:ugcCatalog.filter(x =>
            x &&
            x.moderationVersion === 1 &&
            (!x.model || (
              ugcModels[x.model] &&
              ugcModels[x.model].approved
            ))
          ).slice(-200)
        });

      if (r.startsWith('/api/ugc-models/') && m === 'GET') {
        const id = decodeURIComponent(
          r.slice('/api/ugc-models/'.length)
        );

        const rec = ugcModels[id];

        if (
          !rec ||
          !rec.approved ||
          !/^[a-zA-Z0-9_-]{8,80}$/.test(id)
        )
          return send(res, 404, {
            error:'Model not found or not approved.'
          });

        return fs.readFile(
          modelPath(id, rec.ext),
          (e, data) => e
            ? send(res, 404, { error:'Model file not found.' })
            : sendAsset(
                res,
                200,
                rec.ext === 'glb'
                  ? 'model/gltf-binary'
                  : 'model/gltf+json',
                data
              )
        );
      }

      if (r === '/api/device-check' && (m === 'GET' || m === 'POST')) {
        let installId = url.searchParams.get('installId') || '';

        if (m === 'POST')
          installId = String(
            (await body(req, 2048)).installId || ''
          );

        const until = Number(db.bannedInstalls[installId] || 0);

        if (until > Date.now())
          return send(res, 403, {
            ok:false,
            banned:true,
            until,
            error:'This browser profile is blocked until the ban expires.'
          });

        if (until) {
          delete db.bannedInstalls[installId];
          persist();
        }

        return send(res, 200, {
          ok:true,
          banned:false
        });
      }

      if (r === '/api/owner-ban' && m === 'POST') {
        const p = verify(
          (req.headers.authorization || '').replace(/^Bearer /, '')
        );

        if (!p || !p.o || !isOwnerId(p.id))
          return send(res, 403, {
            error:'Owner permission required.'
          });

        const b = await body(req, 4096);
        const name = String(b.name || '').trim().toLowerCase();
        const days = Math.max(
          1, Math.min(3650, Number(b.days) || 1)
        );

        const id = names.get(name);
        const a = id && db.accounts[id];

        if (!a)
          return send(res, 404, {
            error:'Account not found.'
          });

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

      // ---- account recovery with a one-time code (only its hash is stored) ----
      if (m === 'POST' && (r === '/api/recovery-new' || r === '/api/recover')) {
        if (limited(ip + ':recover', 6))
          return send(res, 429, { error:'Too many attempts. Wait a minute.' });
        const b = await body(req, 4096);
        const same = (value, a, stored) => !!stored && crypto.timingSafeEqual(Buffer.from(hash(value, a.salt), 'hex'), Buffer.from(stored, 'hex'));
        const issue = a => { const code = crypto.randomBytes(10).toString('hex').toUpperCase(); a.recovery = hash(code, a.salt); return code.match(/.{5}/g).join('-'); };

        if (r === '/api/recovery-new') {
          const a = authed(req);
          if (!a) return send(res, 401, { error:'Please log in again.' });
          if (!same(String(b.password || '').slice(0, 100), a, a.hash)) return send(res, 403, { error:'Wrong password.' });
          const code = issue(a); persist();
          return send(res, 200, { ok:true, code });
        }

        const a = db.accounts[names.get(String(b.name || '').trim().toLowerCase())];
        const code = String(b.code || '').replace(/[^0-9a-f]/gi, '').toUpperCase();
        const pw = String(b.password || '');
        if (pw.length < 6 || pw.length > 100) return send(res, 400, { error:'New password must be 6-100 characters.' });
        if (!a || !same(code, a, a.recovery)) return send(res, 401, { error:'Wrong username or recovery code.' });
        a.hash = hash(pw, a.salt);
        a.resetAt = Date.now();
        const next = issue(a); persist();
        return send(res, 200, { ok:true, code:next });
      }

      if (
        m === 'POST' &&
        (r === '/api/signup' || r === '/api/login')
      ) {
        if (limited(ip))
          return send(res, 429, {
            error:'Too many attempts. Wait a minute.'
          });

        const b = await body(req, 4096);
        const name = String(b.name || '').trim();
        const pw = String(b.password || '');
        const installId = String(b.installId || '').slice(0,80);

        if (Number(db.bannedInstalls[installId] || 0) > Date.now())
          return send(res, 403, {
            banned:true,
            error:'This browser profile is blocked until the ban expires.'
          });

        if (r === '/api/signup') {
          if (!NAME_RE.test(name))
            return send(res, 400, {
              error:'Username: 3-16 letters, numbers or underscores.'
            });

          if (/^guest_/i.test(name))
            return send(res, 400, {
              error:'Names starting with guest_ are reserved for guests.'
            });

          if (pw.length < 6 || pw.length > 100)
            return send(res, 400, {
              error:'Password must be 6-100 characters.'
            });

          const isOwnerName = name.toLowerCase() === 'uniblocked';

          if (isOwnerName && (!OWNER_PASSWORD || pw !== OWNER_PASSWORD))
            return send(res, 400, {
              error:'That username is reserved. The site owner must configure OWNER_PASSWORD on the server first.'
            });

          if (names.has(name.toLowerCase()))
            return send(res, 400, {
              error:'That username is taken.'
            });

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

          if (isOwnerName && !db.owners.includes(id))
            db.owners.push(id);   // legacy fallback; ignored once OWNER_NAMES is set

          persist();

          console.log('new account', id, name, isOwnerName ? '(OWNER)' : '');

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

        const a = db.accounts[names.get(name.toLowerCase())];

        const ok = a && crypto.timingSafeEqual(
          Buffer.from(hash(pw, a.salt), 'hex'),
          Buffer.from(a.hash, 'hex')
        );

        if (!ok)
          return send(res, 401, {
            error:'Wrong username or password.'
          });

        if (a.banUntil && a.banUntil > Date.now()) {
          a.installIds = a.installIds || [];

          if (installId && !a.installIds.includes(installId))
            a.installIds.push(installId);

          a.installIds.forEach(install => {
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

      if (r === '/api/owner-check' && m === 'GET') {
        const p = verify(url.searchParams.get('tok'));

        return send(res, 200, {
          ok:!!(
            p &&
            p.o &&
            p.id === url.searchParams.get('id') &&
            isOwnerId(p.id)
          )
        });
      }

      const a = req.replayAccount || authed(req);

      if (!a)
        return send(res, 401, {
          error:'Please log in again.'
        });

      if (await extras(req, res, url, a)) return;

      if (r.startsWith('/api/review')) {
        if (!isOwnerAccount(a)) return send(res, 403, { error:'Not an owner.' });
        const list = reviews();
        if (r === '/api/review' && m === 'GET')
          return send(res, 200, { ok:true, items:list.map(x => ({ id:x.id, kind:x.kind, title:x.title, why:x.why, by:(db.accounts[x.accountId] || {}).name || 'deleted account' })) });
        if (r === '/api/review-item' && m === 'GET') {
          const x = list.find(v => v.id === url.searchParams.get('id'));
          if (!x) return send(res, 404, { error:'Already handled.' });
          const mid = x.body.item && x.body.item.model, rec = mid && ugcModels[mid];
          let model = null;
          if (rec) try { model = { ext:rec.ext, data:fs.readFileSync(modelPath(mid, rec.ext)).toString('base64') }; } catch (_) {}
          return send(res, 200, { ok:true, body:x.body, model });
        }
        if (r === '/api/review-decide' && m === 'POST') {
          const b = await body(req, 2000), x = list.find(v => v.id === b.id);
          if (!x) return send(res, 404, { error:'Already handled.' });
          if (b.ok === true) {
            if (!db.accounts[x.accountId]) return send(res, 400, { error:'That account no longer exists. Deny it instead.' });
            const out = await replay(x);
            if (out.status >= 300) { let why = ''; try { why = JSON.parse(out.text).error; } catch (_) {} return send(res, 400, { error:why || 'Publishing failed.' }); }
          }
          writeJSON('reviews.json', reviews().filter(v => v.id !== x.id));
          return send(res, 200, { ok:true });
        }
      }

      if (a.banUntil && a.banUntil > Date.now())
        return send(res, 403, {
          banned:true,
          until:a.banUntil,
          error:a.banReason || 'This account is temporarily suspended.'
        });

      if (r === '/api/ugc-model' && m === 'POST') {
        const ext = url.searchParams.get('ext') === 'gltf'
          ? 'gltf'
          : 'glb';

        const data = await rawBody(req, 12 * 1024 * 1024);

        if (!data.length)
          return send(res, 400, {
            error:'The model file is empty.'
          });

        let parsed;

        try {
          parsed = extractModelPayload(data, ext);
        } catch (e) {
          return send(res, 400, {
            error:e.message || 'That model file is not valid.'
          });
        }

        const reviewed = await checkedModeration(
          res, parsed.text, parsed.images
        );

        if (!reviewed) return;

        if (reviewed.flagged)
          return moderationReject(res, a, '3D accessory model');

        const id = 'ugcmodel_' + crypto.randomBytes(12).toString('hex');

        fs.writeFileSync(modelPath(id, ext), data);

        ugcModels[id] = {
          ownerId:a.id,
          ext,
          size:data.length,
          createdAt:Date.now(),
          approved:false,
          modelText:parsed.text.slice(0, 12000),
          unsure:reviewed.unsure || null
        };

        persistModels();

        return send(res, 200, {
          ok:true,
          id,
          ext,
          requiresPreview:true
        });
      }

      if (r === '/api/ugc-model-preview' && m === 'POST') {
        const b = await body(req, 1200000);
        const id = String(b.id || '');
        const rec = ugcModels[id];

        if (!rec || rec.ownerId !== a.id || rec.approved)
          return send(res, 404, {
            error:'Pending model not found.'
          });

        const preview = parseDataImage(b.preview);

        if (!preview) {
          try { fs.unlinkSync(modelPath(id, rec.ext)); } catch (_) {}

          delete ugcModels[id];
          persistModels();

          return send(res, 400, {
            error:'The accessory preview could not be read. Please upload the model again.'
          });
        }

        const itemName = plainText(b.name, 24);

        const reviewed = await checkedModeration(
          res,
          [itemName, rec.modelText || ''].join('\n'),
          [preview]
        );

        if (!reviewed) return;

        if (reviewed.flagged) {
          try { fs.unlinkSync(modelPath(id, rec.ext)); } catch (_) {}

          delete ugcModels[id];
          persistModels();

          return moderationReject(res, a, '3D accessory visual preview');
        }

        rec.unsure = reviewed.unsure || rec.unsure;
        rec.approved = true;
        rec.approvedAt = Date.now();
        rec.name = itemName;

        persistModels();

        return send(res, 200, {
          ok:true,
          approved:true
        });
      }

      if (r.startsWith('/api/ugc-model/') && m === 'DELETE') {
        const id = decodeURIComponent(
          r.slice('/api/ugc-model/'.length)
        );

        const rec = ugcModels[id];

        if (!rec || rec.ownerId !== a.id)
          return send(res, 404, {
            error:'Model not found.'
          });

        try { fs.unlinkSync(modelPath(id, rec.ext)); } catch (_) {}

        delete ugcModels[id];
        persistModels();

        return send(res, 200, { ok:true });
      }

      if (r === '/api/ugc' && m === 'POST') {
        const b = await body(req, 500000);
        const src = b && b.item;

        if (!src || typeof src !== 'object')
          return send(res, 400, {
            error:'Missing item details.'
          });

        const name = plainText(src.name, 24);
        const cat = String(src.cat || '');

        if (name.length < 3)
          return send(res, 400, {
            error:'Item names must be 3-24 characters.'
          });

        if (!['shirt','pants','acc','hair'].includes(cat))
          return send(res, 400, {
            error:'That item category is not supported.'
          });

        if (ugcCatalog.filter(x => x.creatorId === a.id).length >= 100)
          return send(res, 429, {
            error:'You have reached the 100 published-item limit.'
          });

        const images = [];

        if (src.imgData != null) {
          const image = parseDataImage(src.imgData);

          if (!image || String(src.imgData).length > 280000)
            return send(res, 400, {
              error:'The clothing image is too large or is not a supported image.'
            });

          images.push(image);
        }

        if (src.thumb != null) {
          const thumb = parseDataImage(src.thumb);

          if (!thumb || String(src.thumb).length > 50000)
            return send(res, 400, {
              error:'The preview image is invalid.'
            });

          // Use thumbnail only when the original image is absent.
          if (src.imgData == null)
            images.push(thumb);
        }

        const modelId = src.model ? String(src.model) : '';

        if (cat === 'acc') {
          const model = ugcModels[modelId];

          if (!model || model.ownerId !== a.id || !model.approved)
            return send(res, 400, {
              error:'Accessories must pass the model and visual-preview moderation checks before publishing.'
            });
        }

        const text = [
          name, cat, src.creator, src.description
        ].filter(Boolean).join('\n');

        const reviewed = await checkedModeration(
          res, text, images
        );

        if (!reviewed) return;

        if (reviewed.flagged)
          return moderationReject(res, a, 'clothing/accessory listing');

        const heldModel = src.model && ugcModels[src.model] && ugcModels[src.model].unsure;
        if (/reviewtest/i.test(src.name)) reviewed.unsure = 'test upload';
        if (!res.approved && (reviewed.unsure || heldModel))
          return holdForReview(res, a, '/api/ugc', 'POST', b, src.model ? '3D model' : 'Image item', src.name, reviewed.unsure || heldModel);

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
          icon:cat === 'shirt' ? '👕' :
               cat === 'pants' ? '👖' :
               cat === 'hair' ? '💇' : '🧩',
          color:color(src.color),
          stripe:color(src.stripe),
          accent:color(src.accent),
          ugc:true,
          moderationVersion:1,
          creator:a.name,
          creatorId:a.id,
          createdAt:Date.now()
        };

        if (src.imgData != null) {
          item.imgData = String(src.imgData);
          item.imgMode = src.imgMode === 'template'
            ? 'template'
            : 'full';
        }

        if (src.thumb != null)
          item.thumb = String(src.thumb);

        if ([
          'plaid','camo','denim','checker','jersey','hoodie'
        ].includes(src.pat))
          item.pat = src.pat;

        if (modelId) {
          const model = ugcModels[modelId];

          item.model = modelId;
          item.modelExt = model.ext;
          item.slot = ['head','neck','front','back','waist','shoulder'].includes(src.slot) ? src.slot : 'head';
          item.ms = Math.max(0.00001, Math.min(10000, Number(src.ms) || 1));
          item.my = Math.max(-2, Math.min(2, Number(src.my) || 0));
          item.mz = Math.max(-2, Math.min(2, Number(src.mz) || 0));
          item.mr = Number.isFinite(Number(src.mr))
            ? Number(src.mr)
            : 0;
        }

        ugcCatalog.push(item);
        persistUgc();

        return send(res, 200, { ok:true, item });
      }

      if (r === '/api/me' && m === 'GET')
        return send(res, 200, pub(a));

      if (r === '/api/games' && m === 'PUT') {
        if (limited(ip, 8))
          return send(res, 429, {
            error:'Too many publishing attempts. Try again in a minute.'
          });

        const b = await body(req, 2 * 1024 * 1024);
        const src = b && b.game;

        if (!src || typeof src !== 'object')
          return send(res, 400, {
            error:'Missing game data.'
          });

        const title = plainText(src.title, 30);
        const text = collectText(src).join('\n');

        if (title.length < 3)
          return send(res, 400, {
            error:'Game titles must be 3-30 characters.'
          });

        if (
          src.data &&
          src.data.parts &&
          (!Array.isArray(src.data.parts) || src.data.parts.length > 3000)
        )
          return send(res, 400, {
            error:'A Studio game can contain at most 3,000 parts.'
          });

        const existing = gameCatalog.find(
          g => g.id === String(src.id || '')
        );

        if (existing && existing.ownerId !== a.id)
          return send(res, 403, {
            error:'You cannot overwrite another creator’s game.'
          });

        const preview = src.moderationPreview
          ? parseDataImage(src.moderationPreview)
          : null;

        if (src.studio && !preview)
          return send(res, 400, {
            error:'The Studio scene preview could not be captured. Reopen Studio and try publishing again.'
          });

        const reviewed = await checkedModeration(
          res,
          text,
          preview ? [preview] : []
        );

        if (!reviewed) return;

        if (reviewed.flagged)
          return moderationReject(res, a, 'Studio/game upload');

        if (!res.approved && /reviewtest/i.test(title)) reviewed.unsure = 'test upload';
        if (reviewed.unsure)
          return holdForReview(res, a, '/api/games', 'PUT', b, 'Game', title, reviewed.unsure);

        const game = sanitizeGame(
          Object.assign({}, src, { title }),
          a
        );

        const idx = gameCatalog.findIndex(g => g.id === game.id);

        if (idx >= 0) gameCatalog[idx] = game;
        else gameCatalog.push(game);

        persistGames();

        return send(res, 200, {
          ok:true,
          game
        });
      }

      if (r === '/api/games-delete' && m === 'POST') {
        const b = await body(req, 4096);
        const id = String(b.id || '');

        const idx = gameCatalog.findIndex(
          g => g.id === id && g.ownerId === a.id
        );

        if (idx < 0)
          return send(res, 404, {
            error:'Game not found or you do not own it.'
          });

        gameCatalog.splice(idx, 1);
        persistGames();

        return send(res, 200, { ok:true });
      }

      if (r === '/api/owner-token' && m === 'POST') {
        if (!isOwnerAccount(a))
          return send(res, 403, {
            error:'Not an owner.'
          });

        return send(res, 200, {
          tok:sign({
            id:a.id,
            o:1,
            exp:Date.now() + 24 * 36e5
          })
        });
      }

      if (r === '/api/rename' && m === 'POST') {
        const n = String(
          (await body(req, 2048)).name || ''
        ).trim();

        if (
          !NAME_RE.test(n) ||
          /^guest_/i.test(n) ||
          n.toLowerCase() === 'uniblocked'
        )
          return send(res, 400, {
            error:'That username is not allowed.'
          });

        const wait = (a.renamedAt || 0) + 7 * DAY_MS - Date.now();
        if (wait > 0)
          return send(res, 429, {
            error:'You can change your username again in ' + Math.ceil(wait / 3600000) + ' hours.'
          });

        const cur = names.get(n.toLowerCase());

        if (cur && cur !== a.id)
          return send(res, 400, {
            error:'That username is taken.'
          });

        names.delete(a.name.toLowerCase());
        a.name = n;
        a.renamedAt = Date.now();
        names.set(n.toLowerCase(), a.id);
        persist();

        return send(res, 200, pub(a));
      }

      if (r === '/api/save' && m === 'PUT') {
        const s = await body(req, 6e6);

        if (!s || typeof s !== 'object')
          return send(res, 400, { error:'bad save' });

        fs.writeFileSync(
          savePath(a.id),
          JSON.stringify(s)
        );

        return send(res, 200, { ok:true });
      }

      if (r === '/api/save' && m === 'GET') {
        let s = null;

        try {
          s = JSON.parse(
            fs.readFileSync(savePath(a.id), 'utf8')
          );
        } catch (_) {}

        return send(res, 200, { save:s });
      }

      return send(res, 404, { error:'not found' });

    } catch (e) {
      console.error('API error:', e);
      return send(res, 400, {
        error:'Server error on ' + url.pathname + ': ' + (e.code || e.message || 'unknown')
      });
    }
  }

  let p = decodeURIComponent(url.pathname);

  if (p === '/') p = '/index.html';

  const f = path.normalize(path.join(DIR, p));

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
    (db.owners.join(', ') || '(none yet: sign up with your configured owner account)')
  );
});