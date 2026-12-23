import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHandler, resolveStatic, Rooms } from '../server/server.mjs';
import { encodeInput, decodeInput } from '../src/net/online.js';
import { parseIceServers } from '../src/net/peer.js';

const server = http.createServer(createHandler(new Rooms()));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

test('static files are served with MIME types; private files and traversal are refused', async () => {
  const index = await fetch(base + '/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);
  assert.equal(index.headers.get('x-content-type-options'), 'nosniff');
  const wasm = await fetch(base + '/vendor/mediapipe/wasm/vision_wasm_internal.wasm', { method: 'HEAD' });
  assert.equal(wasm.headers.get('content-type'), 'application/wasm');
  const classicSave = await fetch(base + '/classic/saves/right_hand_rule.car', { method: 'HEAD' });
  assert.match(classicSave.headers.get('content-type'), /javascript/);
  for (const p of ['/package.json', '/server/server.mjs', '/node_modules/three/package.json', '/.git/config', '/src/../package.json', '/%2e%2e/package.json', '/maps/..%2f..%2fpackage.json']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 404, p);
  }
  assert.equal(resolveStatic('/src/\0x.js'), null);
});

async function post(path, body) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json() };
}

test('rooms: create, join, relay signals, poll, leave', async () => {
  const host = (await post('/api/rooms', { name: 'Host<script>' })).data;
  assert.match(host.code, /^[A-Z2-9]{4}$/);
  const guest = (await post(`/api/rooms/${host.code}/join`, { name: 'Guest' })).data;
  assert.equal(guest.hostId, 'h');
  const hostPoll = await (await fetch(`${base}/api/rooms/${host.code}/poll?token=${host.token}`)).json();
  assert.equal(hostPoll.messages[0].type, 'join');
  assert.equal(hostPoll.messages[0].name, 'Guest');
  const sent = await post(`/api/rooms/${host.code}/send`, { token: host.token, to: guest.peerId, data: { sdp: { type: 'offer', sdp: 'x' } } });
  assert.equal(sent.status, 200);
  const gp = await (await fetch(`${base}/api/rooms/${host.code}/poll?token=${guest.token}`)).json();
  assert.deepEqual(gp.messages[0], { type: 'signal', from: 'h', data: { sdp: { type: 'offer', sdp: 'x' } } });
  // wrong token, unknown room, oversized body
  assert.equal((await post(`/api/rooms/${host.code}/send`, { token: 'nope', to: 'h', data: 1 })).status, 403);
  assert.equal((await post(`/api/rooms/ZZZZ/join`, { name: 'x' })).status, 404);
  const big = await fetch(`${base}/api/rooms/${host.code}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(70 * 1024) }).catch((e) => ({ status: 413, e }));
  assert.equal(big.status, 413);
  await post(`/api/rooms/${host.code}/leave`, { token: guest.token });
  const left = await (await fetch(`${base}/api/rooms/${host.code}/poll?token=${host.token}`)).json();
  assert.equal(left.messages.at(-1).type, 'left');
});

test('rooms hold at most four players', async () => {
  const host = (await post('/api/rooms', { name: 'H' })).data;
  for (let i = 0; i < 3; i++) assert.equal((await post(`/api/rooms/${host.code}/join`, { name: 'P' + i })).status, 200);
  assert.equal((await post(`/api/rooms/${host.code}/join`, { name: 'P4' })).status, 409);
});

test('network input encoding clamps hostile values', () => {
  const enc = encodeInput({ steer: -0.123456, throttle: 1, brake: 0, action: true, allowReverse: false });
  assert.deepEqual(enc, [-0.123, 1, 0, 1, 0, 0, 0]);
  assert.deepEqual(decodeInput(enc), { steer: -0.123, throttle: 1, brake: 0, action: true, respawn: false, allowReverse: false, autoItem: false, autoRespawn: false });
  const evil = decodeInput([1e9, -5, 'x', 1, 1, 1, 'x']);
  assert.deepEqual(evil, { steer: 1, throttle: 0, brake: 0, action: true, respawn: true, allowReverse: true, autoItem: false, autoRespawn: false });
  // hand players' flags survive the trip to the host
  const hands = decodeInput(encodeInput({ steer: 0, throttle: 1, brake: 0, autoItem: true, autoRespawn: true }));
  assert.equal(hands.autoItem, true);
  assert.equal(hands.autoRespawn, true);
  assert.equal(decodeInput('nope'), null);
});

test('ICE server list only accepts stun/turn URLs; TURN logins are parsed', () => {
  assert.deepEqual(parseIceServers(''), []);
  assert.deepEqual(parseIceServers('stun:stun.example.org:3478, https://evil'), [{ urls: ['stun:stun.example.org:3478'] }]);
  assert.deepEqual(parseIceServers('stun:a.example:3478 turn:me:p%40ss@turn.example:3478'), [
    { urls: ['stun:a.example:3478'] },
    { urls: 'turn:turn.example:3478', username: 'me', credential: 'p@ss' },
  ]);
  assert.equal(parseIceServers('turn:me:100%@turn.example')[0].credential, '100%', 'a stray % does not throw');
});

function rawGet(path) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path, method: 'GET' }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

test('hardening: malformed targets, non-JSON posts, guest-to-guest relay, framing, revalidation', async () => {
  // a request target that URL parsing rejects gets a 400, and the server keeps running
  assert.equal(await rawGet('//%zz'), 400);
  assert.equal((await fetch(base + '/api/health')).status, 200);
  // a cross-site form or text/plain post is refused
  const form = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"name":"x"}' });
  assert.equal(form.status, 415);
  // guests can message the host, not each other
  const host = (await post('/api/rooms', { name: 'H' })).data;
  const a = (await post(`/api/rooms/${host.code}/join`, { name: 'A' })).data;
  const b = (await post(`/api/rooms/${host.code}/join`, { name: 'B' })).data;
  assert.equal((await post(`/api/rooms/${host.code}/send`, { token: a.token, to: b.peerId, data: { sdp: 1 } })).status, 403);
  assert.equal((await post(`/api/rooms/${host.code}/send`, { token: a.token, to: 'h', data: { sdp: 1 } })).status, 200);
  // pages can't be framed by other sites; unchanged files revalidate with a 304
  const first = await fetch(base + '/index.html');
  assert.equal(first.headers.get('x-frame-options'), 'DENY');
  assert.match(first.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const etag = first.headers.get('etag');
  assert.ok(etag);
  const again = await fetch(base + '/index.html', { headers: { 'If-None-Match': etag } });
  assert.equal(again.status, 304);
});
