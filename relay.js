// Multiplayer matchmaking and message relay: everyone talks through this server, so no one gets split off
module.exports = ({ send, body }) => {
  // chat seen recently, for the owner's Reports review only -- not a full permanent transcript
  const CHAT_LOG = 400, chatLog = [];
  let terms = []; try { terms = require('./moderation-terms.json').terms; } catch (_) {}
  const clean = t => terms.reduce((s, w) => s.replace(new RegExp(w, 'gi'), '#'.repeat(w.length)), String(t || '').slice(0, 200));
  const rooms = new Map(), MAX = 12;
  const sweep = () => { const old = Date.now() - 20000; for (const [k, room] of rooms) { for (const [id, p] of room.players) if (p.seen < old) room.players.delete(id); if (!room.players.size) rooms.delete(k); } };
  return async (req, res, url, authed, isOwnerId) => {   // authed/isOwnerId only passed in when the server supports it
    const done2 = (o, code) => { send(res, code || 200, o); return true; };
    if (req.method === 'GET' && url.pathname === '/api/chat-log') {
      const a = authed && authed(req);
      if (!a || !isOwnerId || !isOwnerId(a.id)) return done2({ error:'Not an owner.' }, 403);
      return done2({ ok:true, log:chatLog.slice(-200) });
    }
    const r = url.pathname;
    if (req.method !== 'POST' || (r !== '/api/mm/join' && r !== '/api/mm/sync')) return false;
    const b = await body(req, 2000000), id = String(b.id || ''), key = String(b.key || '');
    const done = (o, code = 200) => { send(res, code, o); return true; };
    if (!/^[a-z0-9]{8,24}$/.test(id) || key.length < 8) return done({ error:'Bad player id.' }, 400);
    sweep();
    if (r === '/api/mm/join') {
      for (const room of rooms.values()) { const p = room.players.get(id); if (p && p.key === key) room.players.delete(id); }
      const game = String(b.game || '').slice(0, 80), aid = String(b.id || '').slice(0, 20);
      let name, room;
      if (b.create) {
        do { b.code = String(100000 + Math.floor(Math.random() * 900000)); } while (rooms.has('prv-' + b.code));
        rooms.set('prv-' + b.code, { game, code:b.code, players:new Map() });
      }
      if (b.code) { name = 'prv-' + String(b.code); room = rooms.get(name); if (!room) return done({ error:'No server found with that code.' }, 404); if (room.players.size >= MAX) return done({ error:'That server is full.' }, 409); }
      else if (String(b.join || '').startsWith('pub-') && rooms.has(b.join) && rooms.get(b.join).players.size < MAX) { name = b.join; room = rooms.get(name); }   // join a friend
      else {   // always fill the lowest server with space first
        let slot = 1;
        for (;; slot++) { name = 'pub-' + game + '-' + slot; room = rooms.get(name); if (!room || room.players.size < MAX) break; }
        if (!room) rooms.set(name, room = { game, slot, players:new Map() });
      }
      room.players.set(id, { key, seen:Date.now(), inbox:[], name:'', aid });
      return done({ ok:true, room:name, slot:room.slot || 0, code:room.code || null, game:room.game, host:room.players.keys().next().value });
    }
    const room = rooms.get(String(b.room)), me = room && room.players.get(id);
    if (!me || me.key !== key) return done({ error:'Left the server.' }, 410);
    me.seen = Date.now();
    if (b.name) me.name = String(b.name).slice(0, 16);
    if (room.code && !room.game) room.game = String(b.game || '').slice(0, 80);   // a private server made from the home screen takes the first game played
    for (const m of (Array.isArray(b.out) ? b.out.slice(0, 100) : [])) {
      const to = room.players.get(String(m.to));
      if (!to || !m.d) continue;
      if (m.d.type === 'chat') {
        m.d.text = clean(m.d.text);   // filtered here too, so a modified game cannot skip it
        chatLog.push({ at:Date.now(), game:room.game, room:String(b.room), accountId:me.aid, name:me.name || m.d.name || '?', text:m.d.text });
        if (chatLog.length > CHAT_LOG) chatLog.shift();
      }
      if (m.d.type === 'state') to.inbox = to.inbox.filter(q => q.from !== id || q.d.type !== 'state');
      to.inbox.push({ from:id, d:m.d }); if (to.inbox.length > 200) to.inbox.shift();
    }
    const msgs = me.inbox; me.inbox = [];
    return done({ ok:true, game:room.game, host:room.players.keys().next().value, peers:[...room.players.keys()].filter(p => p !== id), msgs });
  };
};
