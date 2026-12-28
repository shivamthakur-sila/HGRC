// Chrome DevTools Protocol helpers shared by the smoke test (scripts/smoke.mjs) and the
// frame-rate measurement (scripts/perf.mjs): find Chrome, talk to it over Node's built-in
// WebSocket, and drive one page (evaluate, wait, keys, clicks, screenshots).
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function findChrome() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else for (const l of this.listeners) l(msg);
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    return new CDP(ws);
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 60000);
    });
  }
}

export class Page {
  constructor(cdp, sessionId, name) {
    this.cdp = cdp;
    this.sid = sessionId;
    this.name = name;
    this.console = [];
    this.exceptions = [];
    this.requests = [];
    this.blocked = [];
    this.loaded = false;
    cdp.listeners.add((m) => {
      if (m.sessionId !== this.sid) return;
      if (m.method === 'Runtime.consoleAPICalled') this.console.push({ type: m.params.type, text: m.params.args.map((a) => a.value ?? a.description ?? '').join(' ') });
      if (m.method === 'Runtime.exceptionThrown') this.exceptions.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Log.entryAdded') this.console.push({ type: 'log:' + m.params.entry.level, text: m.params.entry.text });
      if (m.method === 'Network.requestWillBeSent') this.requests.push(m.params.request.url.slice(0, 160));
      if (m.method === 'Network.loadingFailed' && m.params.blockedReason) this.blocked.push({ reason: m.params.blockedReason, id: m.params.requestId });
      if (m.method === 'Page.loadEventFired') this.loaded = true;
      if (m.method === 'Page.javascriptDialogOpening') {
        this.dialogs = (this.dialogs || 0) + 1;
        this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      }
    });
  }
  /** @param o.outDir where shot() saves its pictures */
  static async open(cdp, name, { outDir } = {}) {
    // own window per page, so that every page stays visible and keeps animating
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const p = new Page(cdp, sessionId, name);
    p.targetId = targetId;
    p.outDir = outDir;
    for (const d of ['Runtime', 'Page', 'Log', 'Network']) await p.send(d + '.enable');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    return p;
  }
  send(method, params) {
    return this.cdp.send(method, params, this.sid);
  }
  async close() {
    await this.cdp.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {});
  }
  async goto(url) {
    this.loaded = false;
    await this.send('Page.navigate', { url });
    const t = Date.now();
    while (!this.loaded && Date.now() - t < 30000) await sleep(100);
    if (!this.loaded) throw new Error(`${this.name}: load timeout for ${url}`);
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${this.name}: eval failed: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  }
  async waitFor(expression, timeout = 20000, label = expression) {
    const t = Date.now();
    let last;
    while (Date.now() - t < timeout) {
      try {
        last = await this.eval(expression);
        if (last) return last;
      } catch (e) {
        last = e.message;
      }
      await sleep(150);
    }
    throw new Error(`${this.name}: timed out waiting for ${label} (last: ${JSON.stringify(last)})`);
  }
  async key(code, type) {
    const keys = {
      ArrowUp: [38, 'ArrowUp'], ArrowDown: [40, 'ArrowDown'], ArrowLeft: [37, 'ArrowLeft'], ArrowRight: [39, 'ArrowRight'], Escape: [27, 'Escape'],
      KeyW: [87, 'w'], KeyA: [65, 'a'], KeyS: [83, 's'], KeyD: [68, 'd'], KeyR: [82, 'r'], Space: [32, ' ', ' '], Enter: [13, 'Enter', '\r'], Tab: [9, 'Tab'],
    };
    const [vk, key, text] = keys[code];
    // like a real keyboard, Space and Enter also produce text (that is what activates a focused button)
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(type === 'keyDown' && text ? { text } : {}) });
  }
  async shot(file) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(this.outDir || process.cwd(), file), Buffer.from(data, 'base64'));
    return file;
  }
  async mouse(x, y, button = 'left') {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : button, buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    }
    await sleep(60);
  }
  async click(sel) {
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no element ${sel}'); el.click(); return true; })()`);
  }
  async set(sel, value) {
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  }
}
