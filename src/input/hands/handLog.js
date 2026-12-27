// Debug only: records what hand tracking saw, so a steering problem can be replayed in a test.
// Turned on by adding ?handlog to the page address (http://localhost:8080/?handlog).
// It shows short prompts on the hand-check screen and then saves the hand-point coordinates
// (numbers only, no camera images) as a JSON file through the browser's download. Nothing is
// sent anywhere.
const PHASES = [
  [0, 'Get ready: hold both hands up like a steering wheel'],
  [3, 'Hold the wheel LEVEL'],
  [8, 'Turn the wheel LEFT and hold it there'],
  [13, 'Turn the wheel RIGHT and hold it there'],
  [18, 'Turn slowly LEFT, RIGHT, LEFT, RIGHT'],
  [23, 'Make two FISTS'],
];
const DURATION_S = 27;
let started = false;

const r4 = (v) => Math.round(v * 1e4) / 1e4;

/** Starts one recording per page load. `steerings` are the HandSteering objects to watch. */
export function startHandLog(tracker, steerings) {
  if (started) return;
  started = true;
  const banner = document.createElement('div');
  banner.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;padding:10px 18px;border-radius:8px;background:#ffd23f;color:#111;font:600 20px system-ui,sans-serif;text-align:center;box-shadow:0 2px 12px #0008';
  document.body.append(banner);
  const frames = [];
  let t0 = null;
  let done = false;

  const off = tracker.onResult((res, aspect) => {
    if (done) return;
    if (t0 === null) t0 = res.t;
    const s = (res.t - t0) / 1000;
    let ph = 0;
    while (ph + 1 < PHASES.length && s >= PHASES[ph + 1][0]) ph++;
    banner.textContent = `${PHASES[ph][1]} (recording hand data: ${Math.max(0, Math.ceil(DURATION_S - s))} s)`;
    frames.push({
      t: Math.round(res.t - t0),
      ph,
      aspect: r4(aspect),
      hands: res.hands.map((h) => ({ s: r4(h.score), l: h.label, p: h.landmarks.flatMap((q) => [r4(q.x), r4(q.y), r4(q.z ?? 0)]) })),
      out: steerings.map((st) => ({
        steer: r4(st.held.steer),
        brake: st.held.brake,
        angleDeg: r4(st.debug.angleDeg),
        n: st.debug.hands,
        fist: st.fist,
        pinch: st.pinchOn,
        quality: st.quality,
        neutral: st.neutral === null ? null : r4(st.neutral),
      })),
    });
    if (s >= DURATION_S) finish();
  });

  function finish() {
    done = true;
    off();
    const log = {
      format: 'hgrc-handlog',
      version: 1,
      created: new Date().toISOString(),
      delegate: tracker.delegate,
      fps: tracker.stats.fps,
      phases: PHASES.map(([at, text]) => ({ at, text })),
      options: steerings.map((st) => ({ ...st.opts })),
      frames,
    };
    window.__hgrcHandLog = log; // also readable from the developer tools console
    const stamp = log.created.replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const name = `hgrc-handlog-${stamp}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(log)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    banner.textContent = `Done: saved ${name} to your Downloads folder. You can carry on.`;
    setTimeout(() => banner.remove(), 8000);
  }
}
