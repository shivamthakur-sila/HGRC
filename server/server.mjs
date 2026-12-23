#!/usr/bin/env node
// HGRC local server: serves the game files and a small signalling API so that players can find
// each other by room code. Game traffic itself goes directly between browsers (WebRTC); this
// server only relays the connection set-up messages. Node built-ins only, no dependencies.
//
//   node server/server.mjs [--port 8080] [--host 127.0.0.1] [--cert cert.pem --key key.pem]
//
// By default only this computer can connect. For play with other devices on the local network
// start it with --host 0.0.0.0 (then anyone on that network can reach it, including docs/).
//
// Camera access on other devices needs HTTPS (browsers only allow cameras on https:// or
// localhost): pass --cert and --key (see docs/running-and-testing.md).
import http from 'node:http';
import https from 'node:https';
import { readFileSync, createReadStream, statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';

const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));

export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  // classic pages load their saves with <script src>, so these are JavaScript
  '.world': 'text/javascript; charset=utf-8',
  '.car': 'text/javascript; charset=utf-8',
};

// Only these top-level entries are served (no node_modules, .git, server code or certificates).
const PUBLIC = new Set(['index.html', 'editor.html', 'favicon.ico', 'src', 'vendor', 'maps', 'classic', 'docs', 'styles']);

export function resolveStatic(urlPath) {
  let p;
  try {
    p = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return null;
  }
  if (p.includes('\0')) return null;
  if (p === '/' || p === '') p = '/index.html';
  if (p.endsWith('/')) p += 'index.html';
  const rel = normalize(p).replace(/^([/\\])+/, '');
  const top = rel.split(/[/\\]/)[0];
  if (!PUBLIC.has(top)) return null;
  if (rel.split(/[/\\]/).some((part) => part.startsWith('.'))) return null;
  const full = resolve(ROOT, rel);
  if (!full.startsWith(ROOT + sep)) return null;
  return full;
}

// ---------------- signalling rooms ----------------
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 200;
const MAX_PEERS = 4;
const ROOM_IDLE_MS = 15 * 60 * 1000;
const PEER_TIMEOUT_MS = 45 * 1000;
const POLL_MS = 20 * 1000;
const MAX_BODY = 64 * 1024;
const MAX_QUEUE = 300;

export class Rooms {
  constructor() {
    this.rooms = new Map();
  }

  #code() {
    for (let tries = 0; tries < 50; tries++) {
      const bytes = randomBytes(4);
      let c = '';
      for (const b of bytes) c += CODE_CHARS[b % CODE_CHARS.length];
      if (!this.rooms.has(c)) return c;
    }
    throw httpError(503, 'No free room codes, try again.');
  }

  create(name) {
    this.cleanup();
    if (this.rooms.size >= MAX_ROOMS) throw httpError(503, 'Too many rooms on this server.');
    const code = this.#code();
    const room = { code, peers: new Map(), last: Date.now(), next: 2 };
    this.rooms.set(code, room);
    const peer = this.#addPeer(room, 'h', name);
    return { code, peerId: 'h', token: peer.token };
  }

  join(code, name) {
    const room = this.#room(code);
    if (room.peers.size >= MAX_PEERS) throw httpError(409, 'This room is full (4 players).');
    if (!room.peers.has('h')) throw httpError(410, 'The host has left this room.');
    const id = 'p' + room.next++;
    const peer = this.#addPeer(room, id, name);
    this.#push(room, 'h', { type: 'join', from: id, name: peer.name });
    return { code: room.code, peerId: id, token: peer.token, hostId: 'h' };
  }

  send(code, token, to, data) {
    const room = this.#room(code);
    const from = this.#auth(room, token);
    if (!room.peers.has(to)) throw httpError(404, 'No such player in this room.');
    // every link runs between the host and one guest: guests may only message the host
    if (from.id !== 'h' && to !== 'h') throw httpError(403, 'Players can only send to the host.');
    this.#push(room, to, { type: 'signal', from: from.id, data });
  }

  poll(code, token) {
    const room = this.#room(code);
    const peer = this.#auth(room, token);
    peer.seen = Date.now();
    room.last = Date.now();
    if (peer.queue.length) {
      const msgs = peer.queue;
      peer.queue = [];
      return Promise.resolve(msgs);
    }
    return new Promise((resolveP) => {
      const done = () => {
        clearTimeout(timer);
        peer.waiter = null;
        const msgs = peer.queue;
        peer.queue = [];
        resolveP(msgs);
      };
      const timer = setTimeout(done, POLL_MS);
      if (peer.waiter) peer.waiter();
      peer.waiter = done;
    });
  }

  leave(code, token) {
    const room = this.rooms.get(String(code).toUpperCase());
    if (!room) return;
    const peer = [...room.peers.values()].find((p) => p.token === token);
    if (peer) this.#remove(room, peer.id);
  }

  cleanup(now = Date.now()) {
    for (const room of this.rooms.values()) {
      for (const peer of [...room.peers.values()]) {
        if (now - peer.seen > PEER_TIMEOUT_MS && !peer.waiter) this.#remove(room, peer.id);
      }
      if (!room.peers.size || now - room.last > ROOM_IDLE_MS) this.rooms.delete(room.code);
    }
  }

  #remove(room, id) {
    const peer = room.peers.get(id);
    if (!peer) return;
    if (peer.waiter) peer.waiter();
    room.peers.delete(id);
    for (const other of room.peers.keys()) this.#push(room, other, { type: 'left', from: id });
    if (id === 'h') this.rooms.delete(room.code);
  }

  #room(code) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw httpError(404, 'No room with that code.');
    return room;
  }

  #auth(room, token) {
    const peer = [...room.peers.values()].find((p) => p.token === token);
    if (!peer || typeof token !== 'string') throw httpError(403, 'Not a member of this room.');
    return peer;
  }

  #addPeer(room, id, name) {
    const peer = { id, token: randomBytes(16).toString('hex'), name: cleanName(name), queue: [], waiter: null, seen: Date.now() };
    room.peers.set(id, peer);
    return peer;
  }

  #push(room, to, msg) {
    const peer = room.peers.get(to);
    if (!peer) return;
    if (peer.queue.length >= MAX_QUEUE) peer.queue.shift();
    peer.queue.push(msg);
    if (peer.waiter) peer.waiter();
  }
}

function cleanName(name) {
  const n = String(name || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 20);
  return n || 'Player';
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function readBody(req) {
  return new Promise((resolveP, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        req.pause(); // stop reading; the connection is closed after the 413 reply
        reject(httpError(413, 'Message too large.'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolveP({});
      try {
        resolveP(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(httpError(400, 'Body must be JSON.'));
      }
    });
    req.on('error', reject);
  });
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  // no framing by other sites (a <meta> CSP can't set frame-ancestors, so it is sent here)
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
  res.end(body);
}

export function createHandler(rooms = new Rooms()) {
  const sweep = setInterval(() => rooms.cleanup(), 10000);
  sweep.unref?.();
  return async (req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      // a malformed request target must not crash the server
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      return res.end('Bad request');
    }
    try {
      if (url.pathname.startsWith('/api/')) {
        // JSON only: a plain form or text/plain POST from another website is refused, and a
        // cross-site JSON request needs a CORS preflight, which this server never grants
        if (req.method === 'POST' && !/^application\/json\b/i.test(req.headers['content-type'] || '')) throw httpError(415, 'Send JSON (Content-Type: application/json).');
        if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true, rooms: rooms.rooms.size });
        const m = url.pathname.match(/^\/api\/rooms(?:\/([A-Za-z0-9]{4}))?(?:\/(join|send|poll|leave))?$/);
        if (!m) throw httpError(404, 'Unknown API path.');
        const [, code, action] = m;
        if (!code && req.method === 'POST') {
          const body = await readBody(req);
          return sendJson(res, 201, rooms.create(body.name));
        }
        if (code && action === 'join' && req.method === 'POST') {
          const body = await readBody(req);
          return sendJson(res, 200, rooms.join(code, body.name));
        }
        if (code && action === 'send' && req.method === 'POST') {
          const body = await readBody(req);
          rooms.send(code, body.token, String(body.to || ''), body.data);
          return sendJson(res, 200, { ok: true });
        }
        if (code && action === 'poll' && req.method === 'GET') {
          const msgs = await rooms.poll(code, url.searchParams.get('token'));
          return sendJson(res, 200, { messages: msgs });
        }
        if (code && action === 'leave' && req.method === 'POST') {
          const body = await readBody(req);
          rooms.leave(code, body.token);
          return sendJson(res, 200, { ok: true });
        }
        throw httpError(405, 'Method not allowed.');
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'Method not allowed.');
      const file = resolveStatic(url.pathname);
      if (!file) throw httpError(404, 'Not found.');
      let st;
      try {
        st = statSync(file);
      } catch {
        throw httpError(404, 'Not found.');
      }
      if (st.isDirectory()) throw httpError(404, 'Not found.');
      // no-cache = revalidate each time; the ETag lets unchanged files (the 8 MB hand model,
      // the WebAssembly) come back as a short 304 instead of a full download
      const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
      const headers = { 'Cache-Control': 'no-cache', ETag: etag, 'Last-Modified': st.mtime.toUTCString(), ...SECURITY_HEADERS };
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, headers);
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, ...headers });
      if (req.method === 'HEAD') return res.end();
      // pipeline closes the file when the client goes away and turns read errors into a closed reply
      pipeline(createReadStream(file), res, (err) => {
        if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('Read error:', file, err.message);
      });
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      if (res.headersSent) return res.destroy();
      if (status === 413) res.on('finish', () => req.destroy());
      if (url.pathname.startsWith('/api/')) sendJson(res, status, { error: e.message });
      else {
        res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
        res.end(status === 404 ? 'Not found' : e.message);
      }
    }
  };
}

function parseArgs(argv) {
  const out = { port: Number(process.env.PORT) || 8080, host: '127.0.0.1' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') out.port = Number(argv[++i]);
    else if (a === '--host') out.host = argv[++i];
    else if (a === '--cert') out.cert = argv[++i];
    else if (a === '--key') out.key = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node server/server.mjs [--port 8080] [--host 127.0.0.1] [--cert cert.pem --key key.pem]');
    console.log('  --host 0.0.0.0   let other devices on the local network connect (default: this computer only)');
    process.exit(0);
  }
  const handler = createHandler();
  const secure = !!(args.cert && args.key);
  const server = secure ? https.createServer({ cert: readFileSync(args.cert), key: readFileSync(args.key) }, handler) : http.createServer(handler);
  server.listen(args.port, args.host, () => {
    const scheme = secure ? 'https' : 'http';
    console.log(`HGRC server running.`);
    console.log(`  This computer:  ${scheme}://localhost:${args.port}/`);
    if (args.host === '0.0.0.0') {
      for (const ip of lanAddresses()) console.log(`  Local network:  ${scheme}://${ip}:${args.port}/`);
      if (!secure) console.log('  Note: other devices need HTTPS for the camera (hand steering). Start with --cert and --key.');
    } else if (args.host === '127.0.0.1' || args.host === 'localhost') {
      console.log('  Only this computer can connect. For other devices: npm start -- --host 0.0.0.0');
    }
    console.log('Press Ctrl+C to stop.');
  });
}
