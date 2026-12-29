// Camera + MediaPipe Hand Landmarker, all served locally from vendor/ (npm run vendor).
// Frames are processed in memory on this device and never stored or sent anywhere.
// MediaPipe also contains a usage logger that POSTs to odml.pa.googleapis.com; the game pages
// block it with a Content-Security-Policy (connect-src 'self'), see docs/provenance.md.
const BASE = new URL('../../../vendor/mediapipe/', import.meta.url);

/** Main-thread time every hand tracker on this page has spent, in ms (Auto quality leaves it out). */
export const trackingTime = { busyMs: 0 };

export class HandTracker {
  constructor({ maxHands = 2 } = {}) {
    this.maxHands = maxHands;
    this.video = null;
    this.stream = null;
    this.landmarker = null;
    this.delegate = null;
    this.running = false;
    this.latest = { hands: [], t: 0, frame: 0 };
    this.listeners = new Set();
    this._opening = 0; // counts camera openings and closings, so a late one can't switch the camera on
    // busyMs: total main-thread time spent on detection and its listeners (Auto quality leaves it out)
    this.stats = { fps: 0, detectMs: 0, frames: 0, busyMs: 0 };
    this._fpsWindow = [];
  }

  /** Loads the model (GPU first, CPU fallback). Resolves with the delegate used. */
  async load(onStatus = () => {}) {
    if (this.landmarker) return this.delegate;
    onStatus('Loading hand tracking…');
    const { HandLandmarker } = await import(new URL('vision_bundle.mjs', BASE).href);
    this.HandLandmarker = HandLandmarker;
    const fileset = {
      wasmLoaderPath: new URL('wasm/vision_wasm_internal.js', BASE).href,
      wasmBinaryPath: new URL('wasm/vision_wasm_internal.wasm', BASE).href,
    };
    this.fileset = fileset;
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: new URL('hand_landmarker.task', BASE).href, delegate },
      runningMode: 'VIDEO',
      numHands: this.maxHands,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    this.options = options;
    let lastErr;
    for (const delegate of ['GPU', 'CPU']) {
      try {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, options(delegate));
        this.delegate = delegate;
        onStatus(`Hand tracking ready (${delegate})`);
        return delegate;
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error('Hand tracking could not start: ' + (lastErr?.message || lastErr));
  }

  /**
   * Opens the camera. Throws a readable error when it is missing or permission is denied. Returns
   * null, with that camera off again, when close() or a newer opening came first.
   */
  async openCamera(deviceId) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use a camera here. Camera access needs https:// or http://localhost.');
    const constraints = {
      audio: false,
      video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 360 } } : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 360 } },
    };
    const opening = ++this._opening;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (e) {
      const name = e?.name || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') throw new Error('Camera permission was denied. Allow the camera for this site, or pick another control.');
      if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new Error('No camera was found.');
      if (name === 'NotReadableError') throw new Error('The camera is in use by another program.');
      throw new Error('Camera error: ' + (e?.message || name));
    }
    if (opening !== this._opening) {
      for (const tr of stream.getTracks()) tr.stop();
      return null;
    }
    this.stream = stream;
    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    video.srcObject = stream;
    await video.play().catch(() => {});
    await new Promise((resolve) => {
      if (video.readyState >= 2 && video.videoWidth) resolve();
      else video.addEventListener('loadeddata', resolve, { once: true });
      setTimeout(resolve, 4000);
    });
    if (opening !== this._opening) return null; // closed meanwhile: close() stopped the stream
    this.video = video;
    return video;
  }

  get aspect() {
    return this.video && this.video.videoWidth ? this.video.videoWidth / this.video.videoHeight : 16 / 9;
  }

  onResult(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  start() {
    if (this.running || !this.video || !this.landmarker) return;
    this.running = true;
    let lastVideoTime = -1;
    const loop = () => {
      if (!this.running) return;
      const v = this.video;
      if (v.readyState >= 2 && v.videoWidth > 0 && v.currentTime !== lastVideoTime) {
        lastVideoTime = v.currentTime;
        const t0 = performance.now();
        let res;
        try {
          res = this.landmarker.detectForVideo(v, t0);
        } catch (e) {
          res = null;
          this.stats.error = String(e?.message || e);
        }
        const t1 = performance.now();
        const hands = res
          ? (res.landmarks || []).map((lm, i) => ({
              landmarks: lm,
              score: res.handedness?.[i]?.[0]?.score ?? 1,
              label: res.handedness?.[i]?.[0]?.categoryName ?? '',
            }))
          : [];
        this.latest = { hands, t: t1, frame: this.latest.frame + 1 };
        const ms = t1 - t0;
        this.stats.detectMs = this.stats.frames ? this.stats.detectMs * 0.9 + ms * 0.1 : ms;
        this.stats.frames++;
        // a slow GPU path (e.g. software WebGL) is often slower than the CPU path: switch once,
        // judged on the average of frames 6-20 (the first frames include warm-up)
        if (this.stats.frames > 5) this.gpuMs = (this.gpuMs || 0) + ms;
        if (this.delegate === 'GPU' && !this.triedCpu && this.stats.frames === 20 && this.gpuMs / 15 > 120) this.#switchToCpu();
        this._fpsWindow.push(t1);
        while (this._fpsWindow.length && t1 - this._fpsWindow[0] > 1000) this._fpsWindow.shift();
        this.stats.fps = this._fpsWindow.length;
        for (const fn of this.listeners) fn(this.latest, this.aspect);
        const busy = performance.now() - t0;
        this.stats.busyMs += busy;
        trackingTime.busyMs += busy;
      }
      // requestAnimationFrame, not the video's requestVideoFrameCallback: on this PC's Intel GPU
      // (Chrome 159) the video callback stopped firing after the GPU path's first detection, which
      // takes about 10 s, so tracking froze after one or two frames (KI-51, 2026-12-27). The
      // currentTime check above skips a camera frame that was already processed.
      requestAnimationFrame(loop);
    };
    loop();
  }

  async #switchToCpu() {
    this.triedCpu = true;
    try {
      const cpu = await this.HandLandmarker.createFromOptions(this.fileset, this.options('CPU'));
      const old = this.landmarker;
      this.landmarker = cpu;
      this.delegate = 'CPU';
      this.stats.switched = 'GPU detection was slow (' + Math.round(this.stats.detectMs) + ' ms): switched to CPU';
      old.close?.();
    } catch {
      /* keep the GPU path */
    }
  }

  stop() {
    this.running = false;
  }

  /** Stops the camera completely (the browser's camera indicator turns off). */
  close() {
    this.stop();
    this._opening++;
    if (this.stream) for (const tr of this.stream.getTracks()) tr.stop();
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.video = null;
  }

  static async listCameras() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
  }
}

let shared = null;
/** One tracker shared by every hand-controlled player (two players can share one camera). */
export function sharedTracker(maxHands = 2) {
  if (!shared) shared = new HandTracker({ maxHands });
  else if (maxHands > shared.maxHands && shared.landmarker) {
    shared.maxHands = maxHands;
    shared.landmarker.setOptions({ numHands: maxHands }).catch?.(() => {});
  } else if (maxHands > shared.maxHands) shared.maxHands = maxHands;
  return shared;
}
