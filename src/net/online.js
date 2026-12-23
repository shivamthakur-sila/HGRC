// Online races: the host's browser runs the only authoritative simulation. Clients send their
// inputs (never camera images) and receive state snapshots about 20 times a second; each client
// predicts its own car locally and corrects it from the snapshots.
import { Signaling } from './signaling.js';
import { PeerLink } from './peer.js';

export const SNAPSHOT_EVERY = 3; // ticks (60 Hz / 3 = 20 Hz)
export const PROTOCOL = 1;
const STALE_INPUT = Object.freeze({ steer: 0, throttle: 0, brake: 1, action: false, respawn: false, allowReverse: false });

export function encodeInput(i) {
  const flags = (i.autoItem ? 1 : 0) | (i.autoRespawn ? 2 : 0);
  return [Math.round((i.steer || 0) * 1000) / 1000, Math.round((i.throttle || 0) * 100) / 100, Math.round((i.brake || 0) * 100) / 100, i.action ? 1 : 0, i.respawn ? 1 : 0, i.allowReverse === false ? 0 : 1, flags];
}

export function decodeInput(a) {
  if (!Array.isArray(a)) return null;
  const n = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
  const flags = Number.isInteger(a[6]) ? a[6] : 0;
  return { steer: n(a[0], -1, 1), throttle: n(a[1], 0, 1), brake: n(a[2], 0, 1), action: a[3] === 1, respawn: a[4] === 1, allowReverse: a[5] !== 0, autoItem: (flags & 1) === 1, autoRespawn: (flags & 2) === 2 };
}

/** Host side: lobby, connections, input queues and broadcasting. */
export class OnlineHost {
  constructor({ name, iceServers = [], onChange = () => {}, onStatus = () => {} }) {
    this.name = name;
    this.iceServers = iceServers;
    this.onChange = onChange;
    this.onStatus = onStatus;
    this.sig = new Signaling();
    this.links = new Map(); // peerId -> PeerLink
    this.players = [{ peerId: 'h', name, connected: true }];
    this.queues = new Map(); // carId -> { queue, last, ack, lastSeq }
    this.carOf = new Map(); // peerId -> carId
    this.readyWaiters = null;
  }

  async open() {
    const r = await this.sig.host(this.name);
    this.code = r.code;
    this.sig.onMessage((m) => this.#onSignal(m));
    return r.code;
  }

  #onSignal(m) {
    if (m.type === 'join') {
      if (this.started) {
        // the race has started: tell the late joiner instead of leaving them waiting
        this.sig.send(m.from, { busy: true }).catch(() => {});
        return;
      }
      const link = new PeerLink({ initiator: true, iceServers: this.iceServers, send: (d) => this.sig.send(m.from, d) });
      this.links.set(m.from, link);
      this.players.push({ peerId: m.from, name: m.name, connected: false });
      this.onStatus(`${m.name} is joining…`);
      link.on('open', () => {
        const p = this.players.find((x) => x.peerId === m.from);
        if (p) p.connected = true;
        link.send({ t: 'welcome', v: PROTOCOL, you: m.from });
        this.#lobby();
      });
      link.on('message', (msg) => this.#onMessage(m.from, msg));
      link.on('state', (msg) => this.#onState(m.from, msg));
      link.on('close', () => this.#drop(m.from));
      link.start().catch((e) => this.onStatus('Connection error: ' + e.message));
      this.#lobby();
    } else if (m.type === 'signal') {
      this.links.get(m.from)?.handleSignal(m.data).catch((e) => this.onStatus('Connection error: ' + e.message));
    } else if (m.type === 'left') {
      this.#drop(m.from);
    } else if (m.type === 'error') {
      this.onStatus('Signalling stopped: ' + m.error);
    }
  }

  #drop(peerId) {
    const p = this.players.find((x) => x.peerId === peerId);
    if (!p || p.left) return;
    p.left = true;
    p.connected = false;
    this.links.get(peerId)?.close();
    this.links.delete(peerId);
    if (!this.started) this.players = this.players.filter((x) => x.peerId !== peerId);
    this.onStatus(`${p.name} left.`);
    this.#lobby();
    this.onChange({ type: 'left', peerId, carId: this.carOf.get(peerId) });
  }

  #lobby() {
    const players = this.players.map((p) => ({ peerId: p.peerId, name: p.name, connected: p.connected }));
    for (const link of this.links.values()) link.send({ t: 'lobby', players, code: this.code });
    this.onChange({ type: 'lobby', players });
  }

  #onMessage(peerId, msg) {
    if (msg.t === 'ready' && this.readyWaiters) {
      this.readyWaiters.delete(peerId);
      if (!this.readyWaiters.size) this.readyResolve?.();
    }
  }

  #onState(peerId, msg) {
    if (msg.t !== 'in' || !Array.isArray(msg.i)) return;
    const carId = this.carOf.get(peerId);
    const q = carId && this.queues.get(carId);
    if (!q) return;
    const first = msg.s - msg.i.length + 1;
    msg.i.forEach((enc, k) => {
      const seq = first + k;
      if (seq <= q.lastSeq) return;
      const input = decodeInput(enc);
      if (!input) return;
      q.lastSeq = seq;
      q.queue.push({ seq, input });
    });
    q.recv = performance.now();
    if (q.queue.length > 6) q.queue.splice(0, q.queue.length - 2); // fell behind: catch up
  }

  get connectedPeers() {
    return this.players.filter((p) => p.peerId !== 'h' && p.connected);
  }

  /** Sends the race set-up to every client and waits (max 15 s) until they have loaded it. */
  async startRace(config) {
    this.started = true;
    this.carOf.clear();
    this.queues.clear();
    for (const e of config.entrants) {
      if (e.peer && e.peer !== 'h') {
        this.carOf.set(e.peer, e.id);
        this.queues.set(e.id, { queue: [], last: null, ack: 0, lastSeq: 0 });
      }
    }
    this.readyWaiters = new Set(this.connectedPeers.map((p) => p.peerId));
    const ready = new Promise((resolve) => {
      this.readyResolve = resolve;
      setTimeout(resolve, 15000);
    });
    for (const [peerId, link] of this.links) link.send({ t: 'start', config, you: peerId });
    if (this.readyWaiters.size) await ready;
    this.readyWaiters = null;
  }

  /** Next input for a remote car (one per tick), repeating the last one when none arrived. */
  inputFor(carId) {
    const q = this.queues.get(carId);
    if (!q) return null;
    const next = q.queue.shift();
    if (next) {
      q.last = next.input;
      q.ack = next.seq;
    }
    // no input for half a second (tab hidden, connection trouble): brake instead of repeating it
    if (!q.recv || performance.now() - q.recv > 500) return STALE_INPUT;
    return q.last;
  }

  broadcastSnapshot(snap) {
    const acks = {};
    for (const [carId, q] of this.queues) acks[carId] = q.ack;
    const msg = { t: 'snap', s: snap, a: acks };
    for (const link of this.links.values()) link.sendState(msg);
  }

  broadcast(msg) {
    for (const link of this.links.values()) link.send(msg);
  }

  backToLobby() {
    this.started = false;
    this.players = this.players.filter((p) => !p.left);
    this.broadcast({ t: 'lobby-return' });
    this.#lobby();
  }

  close() {
    this.broadcast({ t: 'closed' });
    for (const link of this.links.values()) link.close();
    this.links.clear();
    this.sig.close();
  }
}

/** Client side: joins a room, receives the race set-up, sends inputs, receives snapshots. */
export class OnlineClient {
  constructor({ name, iceServers = [], onEvent = () => {}, onStatus = () => {} }) {
    this.name = name;
    this.iceServers = iceServers;
    this.onEvent = onEvent;
    this.onStatus = onStatus;
    this.sig = new Signaling();
    this.link = null;
    this.history = []; // [{seq, input}]
    this.seq = 0;
    this.snapshots = [];
  }

  async join(code) {
    const r = await this.sig.join(code, this.name);
    this.code = r.code;
    this.peerId = r.peerId;
    this.onStatus('Connecting to the host…');
    this.link = new PeerLink({ initiator: false, iceServers: this.iceServers, send: (d) => this.sig.send(r.hostId, d) });
    this.sig.onMessage((m) => {
      if (m.type === 'signal' && m.from !== r.hostId) return; // only the host may set up this link
      if (m.type === 'signal' && m.data?.busy) return void this.onEvent({ t: 'closed', reason: 'busy' });
      if (m.type === 'signal') this.link.handleSignal(m.data).catch((e) => this.onStatus('Connection error: ' + e.message));
      else if (m.type === 'left' && m.from === r.hostId) this.onEvent({ t: 'closed', reason: 'host-left' });
      else if (m.type === 'error') this.onStatus('Signalling stopped: ' + m.error);
    });
    this.link.on('open', () => this.onStatus('Connected. Waiting for the host to start…'));
    this.link.on('message', (msg) => this.onEvent(msg));
    this.link.on('state', (msg) => {
      if (msg.t === 'snap') this.onEvent(msg);
    });
    this.link.on('close', () => this.onEvent({ t: 'closed', reason: 'lost' }));
    return r;
  }

  ready() {
    this.link?.send({ t: 'ready' });
  }

  /** Records and sends this tick's input; returns its sequence number. */
  sendInput(input) {
    const seq = ++this.seq;
    this.history.push({ seq, input });
    if (this.history.length > 180) this.history.shift();
    const recent = this.history.slice(-3).map((h) => encodeInput(h.input));
    this.link?.sendState({ t: 'in', s: seq, i: recent });
    return seq;
  }

  /** Inputs the host has not processed yet (for re-simulating the own car after a snapshot). */
  pendingAfter(ack) {
    while (this.history.length && this.history[0].seq <= ack) this.history.shift();
    return this.history;
  }

  close() {
    this.link?.close();
    this.sig.close();
  }
}
