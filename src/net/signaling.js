// Client for the room-code signalling API in server/server.mjs (HTTP long polling).
export class Signaling {
  constructor(base = '') {
    this.base = base;
    this.code = null;
    this.token = null;
    this.peerId = null;
    this.handlers = new Set();
    this.polling = false;
    this.closed = false;
  }

  async #post(path, body) {
    const res = await fetch(this.base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Server error ${res.status}`);
    return data;
  }

  async host(name) {
    const r = await this.#post('/api/rooms', { name });
    Object.assign(this, { code: r.code, token: r.token, peerId: r.peerId });
    this.#poll();
    return r;
  }

  async join(code, name) {
    const r = await this.#post(`/api/rooms/${encodeURIComponent(code.toUpperCase())}/join`, { name });
    Object.assign(this, { code: r.code, token: r.token, peerId: r.peerId, hostId: r.hostId });
    this.#poll();
    return r;
  }

  send(to, data) {
    return this.#post(`/api/rooms/${this.code}/send`, { token: this.token, to, data });
  }

  onMessage(fn) {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }

  async #poll() {
    if (this.polling) return;
    this.polling = true;
    let failures = 0;
    while (!this.closed) {
      try {
        const res = await fetch(`${this.base}/api/rooms/${this.code}/poll?token=${encodeURIComponent(this.token)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(data.error || `Server error ${res.status}`), { status: res.status });
        failures = 0;
        for (const m of data.messages || []) for (const h of this.handlers) h(m);
      } catch (e) {
        failures++;
        if (e.status === 403 || e.status === 404 || failures > 5) {
          for (const h of this.handlers) h({ type: 'error', error: e.message });
          break;
        }
        await new Promise((r) => setTimeout(r, 1000 * failures));
      }
    }
    this.polling = false;
  }

  close() {
    this.closed = true;
    if (this.code && this.token) {
      // keepalive: still delivered when the page is closing (the server requires the JSON content type)
      const body = JSON.stringify({ token: this.token });
      fetch(`${this.base}/api/rooms/${this.code}/leave`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
    }
  }
}
