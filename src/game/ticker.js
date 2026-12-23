// A timer that keeps running when the tab is in the background. Browsers pause
// requestAnimationFrame in hidden tabs and slow down page timers; timers inside a worker keep
// ticking, so an online host keeps the race going for everyone while its tab is hidden.
export function createBackgroundTicker(onTick, intervalMs = 16) {
  if (typeof Worker === 'undefined') return { stop() {} };
  const src = 'let t=null;onmessage=(e)=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)};';
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  let worker;
  try {
    worker = new Worker(url);
  } catch {
    URL.revokeObjectURL(url);
    return { stop() {} };
  }
  worker.onmessage = () => onTick(performance.now());
  worker.postMessage(intervalMs);
  return {
    stop() {
      worker.postMessage(0);
      worker.terminate();
      URL.revokeObjectURL(url);
    },
  };
}
