/* Rooms. The host's browser runs the match; friends connect straight to it over WebRTC.
 * PeerJS's free public server is used only to introduce the browsers to each other. */
(function (root) {
  const PREFIX = 'krill-or-be-krilled-1-', LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', SILENT_MS = 12000;
  const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const options = () => { // ?localpeer=9000 points at a local PeerJS server, for testing
    const port = +new URLSearchParams(location.search).get('localpeer');
    return port ? { host: '127.0.0.1', port, path: '/', secure: false } : {};
  };
  const available = () => typeof Peer !== 'undefined' && typeof RTCPeerConnection !== 'undefined';
  const explain = e => ({
    'peer-unavailable': 'No room has that code. Check it with whoever is hosting.',
    'browser-incompatible': 'This browser can’t connect to other players.',
  }[e && e.type] || 'Couldn’t reach the matchmaking server. Check your connection and try again.');

  /* on: { ready(code), join(name) -> player | {err}, leave(id), message(id, msg), fail(text) } */
  function hostRoom(on, tries = 0) {
    const code = newCode(), conns = new Map();
    let peer = new Peer(PREFIX + code, options()), open = false, closed = false, inner = null;
    peer.on('open', () => { if (!open) { open = true; on.ready(code); } });
    peer.on('disconnected', () => { if (!closed && !peer.destroyed) setTimeout(() => { if (!closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000); });
    peer.on('error', e => {
      if (open || closed) return; // a running room survives losing the matchmaking server
      closed = true; peer.destroy();
      if (e.type === 'unavailable-id' && tries < 4) inner = hostRoom(on, tries + 1); else on.fail(explain(e));
    });
    peer.on('connection', c => {
      let id = null; c.seen = Date.now();
      const drop = () => { if (id !== null && conns.delete(id)) on.leave(id); };
      c.on('data', m => {
        c.seen = Date.now();
        if (!m || typeof m !== 'object') return;
        if (id === null) {
          if (m.t !== 'hello') return;
          const p = on.join(m.name, pid => { id = pid; conns.set(pid, c); });
          if (p.err) { conns.delete(id); id = null; c.send({ t: 'refused', why: p.err }); setTimeout(() => c.close(), 500); }
        } else if (m.t === 'bye') { drop(); c.close(); } else on.message(id, m);
      });
      c.on('close', drop); c.on('error', drop); c.drop = drop;
    });
    const beat = setInterval(() => {
      for (const c of [...conns.values()]) { if (Date.now() - c.seen > SILENT_MS) { c.drop(); c.close(); } else if (c.open) c.send({ t: 'beat' }); }
    }, 2000);
    return {
      send(id, m) { if (inner) return inner.send(id, m); const c = conns.get(id); if (c && c.open) c.send(m); },
      close() { closed = true; clearInterval(beat); if (inner) inner.close(); conns.forEach(c => { if (c.open) c.send({ t: 'bye' }); }); setTimeout(() => peer.destroy(), 200); },
    };
  }

  /* on: { message(msg), fail(text) } */
  function joinRoom(code, name, on) {
    const peer = new Peer(options());
    let conn = null, done = false, seen = Date.now(), linked = false;
    const fail = why => { if (done) return; done = true; clearInterval(beat); peer.destroy(); on.fail(why); };
    peer.on('open', () => {
      if (conn) return;
      conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      conn.on('open', () => { linked = true; seen = Date.now(); conn.send({ t: 'hello', name }); });
      conn.on('data', m => {
        seen = Date.now();
        if (!m || typeof m !== 'object' || m.t === 'beat') return;
        if (m.t === 'refused') fail(String(m.why)); else if (m.t === 'bye') fail('The host closed the room.'); else on.message(m);
      });
      conn.on('close', () => fail('Lost the connection to the host.'));
    });
    peer.on('error', e => { if (!linked) fail(explain(e)); });
    const beat = setInterval(() => {
      if (conn && conn.open) conn.send({ t: 'beat' });
      if (Date.now() - seen > (linked ? SILENT_MS : 20000)) fail(linked ? 'Lost the connection to the host.' : 'Found no way through to that room. Some school and work networks block this, so try another network.');
    }, 2000);
    return {
      send(m) { if (conn && conn.open) conn.send(m); },
      close() { if (done) return; done = true; clearInterval(beat); if (conn && conn.open) conn.send({ t: 'bye' }); setTimeout(() => peer.destroy(), 200); },
    };
  }

  root.KrillNet = { hostRoom, joinRoom, available, LETTERS };
})(window);
