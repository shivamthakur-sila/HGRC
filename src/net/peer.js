// One WebRTC link between the host and a client, with two data channels:
//  'ctl'   ordered and reliable: lobby, map, start, events, results
//  'state' unordered, no retransmits: inputs (client -> host) and snapshots (host -> client)
// ICE: no servers by default, so it works on the same local network without contacting any
// outside service. Optional STUN/TURN URLs can be set in Settings for play across networks.
const CHUNK = 12000; // characters per data-channel message, well under the common 16 KiB limit
const MAX_CHUNKS = 512; // largest reliable message: about 6 MB (a big map)
const MAX_PARTIAL = 4; // messages being reassembled at once

/**
 * Parses the Settings field: STUN/TURN URLs separated by spaces or commas.
 * TURN needs a login: write it as turn:USER:PASSWORD@host:port (or turns:...).
 */
export function parseIceServers(text) {
  const decode = (s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s; // a stray % is part of the password, not an escape
    }
  };
  const stun = [];
  const out = [];
  for (const s of String(text || '').split(/[\s,]+/)) {
    const m = /^(turns?):([^:@\s]+):([^@\s]+)@(\S+)$/i.exec(s.trim());
    if (m) out.push({ urls: `${m[1]}:${m[4]}`, username: decode(m[2]), credential: decode(m[3]) });
    else if (/^(stun|turns?):/i.test(s.trim())) stun.push(s.trim());
  }
  return stun.length ? [{ urls: stun }, ...out] : out;
}

export class PeerLink {
  constructor({ initiator, iceServers = [], send }) {
    this.initiator = initiator;
    this.sendSignal = send;
    this.pc = new RTCPeerConnection({ iceServers });
    this.handlers = { message: new Set(), state: new Set(), open: new Set(), close: new Set() };
    this.ctl = null;
    this.state = null;
    this.partial = new Map();
    this.opened = false;
    if (initiator) {
      this.#setup(this.pc.createDataChannel('ctl', { ordered: true }));
      this.#setup(this.pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 }));
    } else {
      this.pc.ondatachannel = (e) => this.#setup(e.channel);
    }
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      clearTimeout(this.dropTimer);
      if (s === 'failed' || s === 'closed') this.#closed(s);
      // 'disconnected' often recovers by itself (a Wi-Fi hiccup): give it 5 s
      else if (s === 'disconnected') this.dropTimer = setTimeout(() => this.pc.connectionState === 'disconnected' && this.#closed('disconnected'), 5000);
    };
  }

  #closed(reason) {
    if (this.isClosed) return;
    this.isClosed = true;
    for (const h of this.handlers.close) h(reason);
  }

  on(type, fn) {
    this.handlers[type].add(fn);
    return () => this.handlers[type].delete(fn);
  }

  #setup(ch) {
    if (ch.label === 'ctl') this.ctl = ch;
    else this.state = ch;
    ch.onopen = () => {
      if (this.ctl?.readyState === 'open' && this.state?.readyState === 'open' && !this.opened) {
        this.opened = true;
        for (const h of this.handlers.open) h();
      }
    };
    ch.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (ch.label === 'state') {
        for (const h of this.handlers.state) h(msg);
        return;
      }
      if (msg.t === 'chunk') {
        const { n, i } = msg;
        if (!Number.isInteger(n) || n < 1 || n > MAX_CHUNKS || !Number.isInteger(i) || i < 0 || i >= n || typeof msg.d !== 'string') return;
        let p = this.partial.get(msg.id);
        if (p && p.parts.length !== n) return;
        if (!p) {
          if (this.partial.size >= MAX_PARTIAL) this.partial.delete(this.partial.keys().next().value); // drop the oldest
          this.partial.set(msg.id, (p = { parts: new Array(n), got: 0 }));
        }
        if (p.parts[msg.i] === undefined) {
          p.parts[msg.i] = msg.d;
          p.got++;
        }
        if (p.got === msg.n) {
          this.partial.delete(msg.id);
          try {
            msg = JSON.parse(p.parts.join(''));
          } catch {
            return;
          }
        } else return;
      }
      for (const h of this.handlers.message) h(msg);
    };
    ch.onclose = () => this.#closed('closed');
  }

  /** Waits for ICE gathering so offers and answers carry all candidates (no trickle). */
  async #gathered(timeout = 2500) {
    if (this.pc.iceGatheringState === 'complete') return;
    await new Promise((resolve) => {
      const t = setTimeout(resolve, timeout);
      this.pc.addEventListener('icegatheringstatechange', () => {
        if (this.pc.iceGatheringState === 'complete') {
          clearTimeout(t);
          resolve();
        }
      });
    });
  }

  async start() {
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this.#gathered();
    await this.sendSignal({ sdp: this.pc.localDescription });
  }

  async handleSignal(data) {
    if (!data?.sdp) return;
    await this.pc.setRemoteDescription(data.sdp);
    if (data.sdp.type === 'offer') {
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      await this.#gathered();
      await this.sendSignal({ sdp: this.pc.localDescription });
    }
  }

  /** Reliable message; large ones (maps) are split into chunks. */
  send(msg) {
    if (this.ctl?.readyState !== 'open') return false;
    const text = JSON.stringify(msg);
    if (text.length <= CHUNK) {
      this.ctl.send(text);
      return true;
    }
    const id = Math.random().toString(36).slice(2);
    const n = Math.ceil(text.length / CHUNK);
    for (let i = 0; i < n; i++) this.ctl.send(JSON.stringify({ t: 'chunk', id, i, n, d: text.slice(i * CHUNK, (i + 1) * CHUNK) }));
    return true;
  }

  /** Unreliable, latest-wins message (inputs and snapshots). */
  sendState(msg) {
    if (this.state?.readyState !== 'open') return false;
    if (this.state.bufferedAmount > 64 * 1024) return false; // drop rather than queue stale state
    this.state.send(JSON.stringify(msg));
    return true;
  }

  close() {
    clearTimeout(this.dropTimer);
    try {
      this.pc.close();
    } catch {
      /* already closed */
    }
  }
}
