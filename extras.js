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

  return async (req, res, url, a) => {
    const r = url.pathname, m = req.method, siteOwner = isOwnerId(a.id), owner = siteOwner && String(a.name).toLowerCase() === (process.env.REVIEW_NAME || 'Mr_Bill').toLowerCase();
    const done = (o, code = 200) => { send(res, code, o); return true; };
    const state = () => { const w = wallet(a.id); return done({ ok:true, tix:w.bal, owned:w.owned, daily:w.daily === today(), quests:w.day === today() ? w.quests : [] }); };
    if (r === '/api/wallet' && m === 'GET') return state();
    if (r === '/api/wallet/daily' && m === 'POST') {
      const w = wallet(a.id);
      if (w.daily !== today()) { w.daily = today(); w.bal += 100; save(); }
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
      const b = await body(req, 5000);
      if (x.reports.filter(q => q.by === a.id).length >= 20) return done({ error:'You have too many open reports.' }, 429);
      x.reports.push({ id:Date.now().toString(36) + Math.random().toString(36).slice(2, 6), by:a.id, byName:a.name, who:String(b.who || '').slice(0, 30), why:String(b.why || '').slice(0, 300), at:Date.now() }); save();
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
    return false;
  };
};
