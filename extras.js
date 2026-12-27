// Tix shop (Stripe), report queue, game likes/favorites
const https = require('https');
const PACKS = { small:{ tix:400, cents:99 }, medium:{ tix:2200, cents:499 }, large:{ tix:4800, cents:999 } };
const KEY = process.env.STRIPE_SECRET_KEY || '', SITE = (process.env.SITE_URL || '').replace(/\/$/, '');

const stripe = (method, path, params) => new Promise((ok, no) => {
  const data = params ? new URLSearchParams(params).toString() : '';
  const r = https.request({ host:'api.stripe.com', path:'/v1/' + path, method, headers:{ Authorization:'Bearer ' + KEY, 'Content-Type':'application/x-www-form-urlencoded', 'Content-Length':Buffer.byteLength(data) } }, s => {
    let t = ''; s.on('data', c => t += c);
    s.on('end', () => { try { const j = JSON.parse(t); j.error ? no(new Error(j.error.message)) : ok(j); } catch (e) { no(e); } });
  });
  r.on('error', no); r.end(data);
});

module.exports = ({ db, body, send, readJSON, writeJSON, savePath, ugc, dir, isOwnerId }) => {
  const x = Object.assign({ orders:{}, reports:[], likes:{}, favs:{} }, readJSON('extras.json', {}));
  const save = () => writeJSON('extras.json', x);
  const flip = (map, k, id) => { const l = map[k] || (map[k] = []); const i = l.indexOf(id); i < 0 ? l.push(id) : l.splice(i, 1); };

  // Tix live here, not in the player's save
  const fs = require('fs'), QUESTS = { q_play:40, q_jump:30, q_score:50 }, today = () => new Date().toISOString().slice(0, 10);
  const prices = {};
  for (const [, id, p] of fs.readFileSync(dir + '/index.html', 'utf8').matchAll(/id:'([a-z0-9_]+)'[^}]{0,120}?price: ?(\d+)/g)) prices[id] = +p;
  if (!x.wallet) {   // first run only: carry over existing balances (capped, since old saves could be edited)
    x.wallet = {};
    for (const id of Object.keys(db.accounts)) {
      let s = {}; try { s = JSON.parse(fs.readFileSync(savePath(id), 'utf8')); } catch (_) {}
      x.wallet[id] = { bal:Math.max(0, Math.min(10000, Math.floor(Number(s.tix ?? 100)) || 0)), owned:Array.isArray(s.owned) ? s.owned.slice(0, 500) : [], quests:[] };
    }
    Object.values(x.orders).forEach(o => { if (o.paid) o.credited = true; });
    save();
  }
  const wallet = id => x.wallet[id] || (x.wallet[id] = { bal:100, owned:[], quests:[] });
  const credit = () => Object.values(x.orders).forEach(o => { if (o.paid && !o.credited) { wallet(o.account).bal += o.tix; o.credited = true; } });

  const online = {}, lastMsg = {}, where = {}, asks = {}, accepted = {};   // presence and join requests live in memory
  let banned = []; try { banned = JSON.parse(fs.readFileSync(dir + '/moderation-terms.json', 'utf8')).terms; } catch (_) {}
  return async (req, res, url, a) => {
    const r = url.pathname, m = req.method, siteOwner = isOwnerId(a.id), owner = siteOwner && String(a.name).toLowerCase() === (process.env.REVIEW_NAME || 'Mr_Bill').toLowerCase();
    const done = (o, code = 200) => { send(res, code, o); return true; };
    const state = () => { const w = wallet(a.id); return done({ ok:true, tix:w.bal, owned:w.owned, daily:w.daily === today(), quests:w.day === today() ? w.quests : [] }); };
    if (r === '/api/wallet' && m === 'GET') return state();
    if (r === '/api/wallet/daily' && m === 'POST') {
      const w = wallet(a.id);
      if (w.daily !== today()) { w.daily = today(); w.bal += 20; save(); }
      return state();
    }
    if (r === '/api/wallet/quest' && m === 'POST') {
      const id = String((await body(req, 1000)).id), w = wallet(a.id);
      if (!Object.prototype.hasOwnProperty.call(QUESTS, id)) return done({ error:'Unknown quest.' }, 400);
      if (w.day !== today()) { w.day = today(); w.quests = []; }
      if (!w.quests.includes(id)) { w.quests.push(id); w.bal += QUESTS[id]; save(); }
      return state();
    }
    if (r === '/api/wallet/spend' && m === 'POST') {
      const id = String((await body(req, 1000)).item), w = wallet(a.id);
      const item = ugc.find(i => i.id === id);
      const price = item ? Math.max(0, Math.floor(Number(item.price)) || 0) : Object.prototype.hasOwnProperty.call(prices, id) ? prices[id] : null;
      if (price === null) return done({ error:'That item is not for sale.' }, 400);
      if (!w.owned.includes(id)) {
        if (w.bal < price) return done({ error:'Not enough Tix.' }, 400);
        w.bal -= price; w.owned.push(id); save();
      }
      return state();
    }
    if (r === '/api/shop/buy' && m === 'POST') {
      if (!KEY || !SITE) return done({ error:'The shop is not set up yet.' }, 503);
      const p = PACKS[(await body(req, 1000)).pack];
      if (!p) return done({ error:'Unknown pack.' }, 400);
      const s = await stripe('POST', 'checkout/sessions', { mode:'payment', success_url:SITE + '/?paid=1', cancel_url:SITE + '/', client_reference_id:a.id,
        'line_items[0][quantity]':1, 'line_items[0][price_data][currency]':'usd', 'line_items[0][price_data][unit_amount]':p.cents, 'line_items[0][price_data][product_data][name]':p.tix + ' Tix' });
      x.orders[s.id] = { account:a.id, tix:p.tix, paid:false }; save();
      return done({ ok:true, url:s.url });
    }
    if (r === '/api/shop/claim' && m === 'POST') {
      const mine = Object.entries(x.orders).filter(([, o]) => o.account === a.id);
      for (const [id, o] of mine.filter(([, o]) => !o.paid && !o.expired).slice(-10)) {
        const s = await stripe('GET', 'checkout/sessions/' + encodeURIComponent(id));
        if (s.payment_status === 'paid') o.paid = true; else if (s.status === 'expired') o.expired = true;
      }
      credit(); save();
      return state();
    }
    if (r === '/api/report' && m === 'POST') {
      const b = await body(req, 500000);   // raised to allow an attached voice clip
      if (x.reports.filter(q => q.by === a.id).length >= 20) return done({ error:'You have too many open reports.' }, 429);
      const rep = { id:Date.now().toString(36) + Math.random().toString(36).slice(2, 6), by:a.id, byName:a.name, who:String(b.who || '').slice(0, 30), why:String(b.why || '').slice(0, 300), at:Date.now() };
      // voice evidence: capped size, kept only until the owner reviews/dismisses this report
      if (typeof b.audio === 'string' && b.audio.length && b.audio.length < 400000 && /^[A-Za-z0-9+/=]+$/.test(b.audio)) rep.audio = b.audio;
      x.reports.push(rep); save();
      return done({ ok:true });
    }
    if (r === '/api/reports' && m === 'GET') return owner ? done({ ok:true, reports:x.reports.slice(-100) }) : done({ error:'Not an owner.' }, 403);
    if (r === '/api/report-close' && m === 'POST') {
      if (!owner) return done({ error:'Not an owner.' }, 403);
      const b = await body(req, 1000); x.reports = x.reports.filter(q => q.id !== b.id); save();
      return done({ ok:true });
    }
    if (r === '/api/social' && m === 'GET') return done({ ok:true, reviewer:owner, me:a.id, likes:x.likes, favs:x.favs[a.id] || [] });
    if ((r === '/api/like' || r === '/api/fav') && m === 'POST') {
      const game = String((await body(req, 1000)).game || '').slice(0, 80);
      if (!/^[\w-]+$/.test(game) || game in {}) return done({ error:'Bad game id.' }, 400);
      r === '/api/like' ? flip(x.likes, game, a.id) : flip(x.favs, a.id, game); save();
      return done({ ok:true });
    }
    // ---- friends, profiles, blocking and friends-only chat ----
    const F = k => x[k] || (x[k] = {}), list = (k, id) => F(k)[id] || (F(k)[id] = []);
    const drop = (k, id, other) => { F(k)[id] = list(k, id).filter(v => v !== other); };
    online[a.id] = Date.now();
    const playing = id => where[id] && Date.now() - where[id].at < 20000 ? where[id] : null;
    const friendOk = id => has(id) && list('friends', a.id).includes(id) && !blockedPair(id);
    const has = id => Object.prototype.hasOwnProperty.call(db.accounts, id);
    const card = id => ({ id, name:db.accounts[id].name, online:Date.now() - (online[id] || 0) < 90000, playing:!!playing(id), private:!!(playing(id) || {}).code, owner:!!isOwnerId(id) && F('badge')[id] !== false });
    const blockedPair = id => list('blocks', a.id).includes(id) || list('blocks', id).includes(a.id);
    const status = id => ({ friend:list('friends', a.id).includes(id), sent:list('requests', id).includes(a.id), incoming:list('requests', a.id).includes(id), blocked:list('blocks', a.id).includes(id) });
    const chatKey = id => [a.id, id].sort().join('-');
    const clean = t => banned.reduce((s, w) => s.replace(new RegExp(w, 'gi'), '#'.repeat(w.length)), String(t || '').slice(0, 200));
    if (r === '/api/friends' && m === 'GET') return done({ ok:true, friends:list('friends', a.id).filter(has).map(card), requests:list('requests', a.id).filter(has).map(card) });
    if (r === '/api/people' && m === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 30);
      return done({ ok:true, people:q.length < 2 ? [] : Object.keys(db.accounts).filter(id => id !== a.id && !list('blocks', id).includes(a.id) && String(db.accounts[id].name).toLowerCase().includes(q)).slice(0, 20).map(card) });
    }
    if (r === '/api/profile' && m === 'GET') {
      const id = String(url.searchParams.get('id')); if (!has(id) || list('blocks', id).includes(a.id)) return done({ error:'Player not found.' }, 404);
      let s = {}; try { s = JSON.parse(fs.readFileSync(savePath(id), 'utf8')); } catch (_) {}
      const items = {};   // uploaded items the viewer's catalog may not have
      Object.values(s.equipped || {}).forEach(v => { const it = ugc.find(i => i.id === v); if (it) items[v] = it; });
      const avatar = { skin:s.skin, body:s.body, face:s.face, equipped:s.equipped || {}, items };
      return done({ ok:true, ...card(id), bio:F('bios')[id] || '', avatar, self:id === a.id, ...status(id) });
    }
    if (r === '/api/owner-badge' && m === 'POST') {
      if (!isOwnerId(a.id)) return done({ error:'Not an owner.' }, 403);
      F('badge')[a.id] = (await body(req, 200)).show !== false; save();
      return done({ ok:true });
    }
    if (r === '/api/bio' && m === 'POST') {
      const bio = clean((await body(req, 2000)).bio);
      if (bio === (F('bios')[a.id] || '')) return done({ ok:true });
      const wait = (F('bioAt')[a.id] || 0) + 600000 - Date.now();
      if (wait > 0) return done({ error:'You can change your bio again in ' + Math.ceil(wait / 60000) + ' min.' }, 429);
      F('bios')[a.id] = bio; F('bioAt')[a.id] = Date.now(); save(); return done({ ok:true });
    }
    if ((r === '/api/friend' || r === '/api/block') && m === 'POST') {
      const b = await body(req, 1000), id = String(b.id);
      if (!has(id) || id === a.id) return done({ error:'Player not found.' }, 404);
      const unlink = () => [[a.id, id], [id, a.id]].forEach(([p, q]) => { drop('friends', p, q); drop('requests', p, q); });
      if (r === '/api/block') { if (b.off) drop('blocks', a.id, id); else { unlink(); if (!list('blocks', a.id).includes(id)) list('blocks', a.id).push(id); } }
      else if (b.off) unlink();
      else {
        if (blockedPair(id)) return done({ error:'You cannot add this player.' }, 403);
        if (list('friends', a.id).includes(id)) return done({ ok:true });
        if (list('requests', a.id).includes(id)) { unlink(); list('friends', a.id).push(id); list('friends', id).push(a.id); }
        else if (!list('requests', id).includes(a.id)) { if (list('requests', id).length >= 100) return done({ error:'Their request list is full.' }, 429); list('requests', id).push(a.id); }
      }
      save(); return done({ ok:true });
    }
    if (r === '/api/presence' && m === 'POST') {
      const b = await body(req, 1000), game = String(b.game || '').slice(0, 80), room = String(b.room || '').slice(0, 100), code = String(b.code || '');
      where[a.id] = game ? { at:Date.now(), game, room, code:/^\d{6}$/.test(code) ? code : '' } : null;
      const pending = Object.entries(asks[a.id] || {}).filter(([id, at]) => Date.now() - at < 60000 && friendOk(id)).map(([id]) => card(id));
      const go = accepted[a.id]; delete accepted[a.id];
      return done({ ok:true, asks:pending, go:go || null });
    }
    if (r === '/api/join' && m === 'POST') {
      const id = String((await body(req, 1000)).id); if (!friendOk(id)) return done({ error:'You can only join friends.' }, 403);
      const t = playing(id); if (!t) return done({ error:'They are not in a game.' }, 404);
      if (!t.code) return done({ ok:true, game:t.game, room:t.room });
      (asks[id] || (asks[id] = {}))[a.id] = Date.now();   // the code is only handed over if they accept
      return done({ ok:true, asked:true });
    }
    if (r === '/api/join-answer' && m === 'POST') {
      const b = await body(req, 1000), id = String(b.id), at = (asks[a.id] || {})[id];
      if (asks[a.id]) delete asks[a.id][id];
      const t = playing(a.id);
      if (b.ok && at && Date.now() - at < 60000 && t && t.code && friendOk(id)) accepted[id] = { code:t.code, name:a.name };
      return done({ ok:true });
    }
    if (r === '/api/turn' && m === 'GET') {   // voice relay login, kept in server variables
      const urls = String(process.env.TURN_URLS || '').split(',').map(s => s.trim()).filter(u => /^turns?:/.test(u));
      const username = process.env.TURN_USERNAME, credential = process.env.TURN_CREDENTIAL;
      return urls.length && username && credential ? done({ ok:true, iceServers:[{ urls, username, credential }] }) : done({ error:'Voice chat is not set up yet.' }, 503);
    }
    if (r === '/api/dm') {
      const b = m === 'POST' ? await body(req, 2000) : null, id = String(b ? b.id : url.searchParams.get('id'));
      if (!has(id) || !list('friends', a.id).includes(id) || blockedPair(id)) return done({ error:'You can only chat with friends.' }, 403);
      const log = list('dms', chatKey(id));
      if (b) {
        if (Date.now() - (lastMsg[a.id] || 0) < 800) return done({ error:'You are sending messages too fast.' }, 429);
        const text = clean(b.text).trim(); if (!text) return done({ error:'Type a message.' }, 400);
        lastMsg[a.id] = Date.now(); log.push({ from:a.id, text }); if (log.length > 50) log.shift(); save();
      }
      return done({ ok:true, me:a.id, messages:log });
    }
    return false;
  };
};
