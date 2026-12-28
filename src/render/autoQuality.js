// Auto quality (D-009, plan Task 13): one step down the ladder per slow 3-second window while
// racing, never back up. Pure logic, no DOM: the session feeds it frame times and applies the steps.
//
// The ladder gives up the effects before the realism (design 5.3.6). Steps 1-4 apply at once;
// step 5 (Low) swaps every material, so the session saves it and it takes effect from the next race.
//
// Time a frame spent on work the graphics can't change (hand tracking, which runs on the same main
// thread) is left out of the judgement: lowering the graphics wouldn't make that part faster
// (owner decision D-010, 2026-12-28).

export const LADDER = Object.freeze(['full', 'lower-resolution', 'no-speed-effect', 'no-bloom', 'no-shadows', 'low']);

/** What a ladder step keeps. Each step also has everything the steps before it gave up. */
export function stepSettings(step) {
  const s = Math.max(0, Math.min(LADDER.length - 1, Math.floor(Number(step) || 0)));
  return { pixelScale: s >= 1 ? 0.75 : 1, speedFx: s < 2, bloom: s < 3, shadows: s < 4, low: s >= 5 };
}

export class AutoQuality {
  #step;
  #sum = 0; // real frame time in the window: the window lasts windowMs of it
  #work = 0; // the part Auto judges: frame time minus time spent on other work
  #count = 0;

  constructor({ step = 0, windowMs = 3000, limitMs = 22, maxStep = 5 } = {}) {
    this.windowMs = windowMs;
    this.limitMs = limitMs;
    this.maxStep = maxStep;
    this.#step = Math.max(0, Math.min(maxStep, Math.floor(Number(step) || 0)));
  }

  get step() {
    return this.#step;
  }

  /**
   * One frame's duration, and how much of it went to other work (hand tracking). Returns the new
   * step when Auto steps down, otherwise null. Frames outside racing reset the window; frames over
   * 250 ms (a tab switch, a hitch) are ignored.
   */
  sample(frameMs, racing, otherMs = 0) {
    if (!racing) {
      this.#sum = 0;
      this.#work = 0;
      this.#count = 0;
      return null;
    }
    if (!(frameMs > 0) || frameMs > 250) return null;
    this.#sum += frameMs;
    this.#work += Math.max(0, frameMs - (otherMs > 0 ? otherMs : 0));
    this.#count++;
    if (this.#sum < this.windowMs) return null;
    const mean = this.#work / this.#count;
    this.#sum = 0;
    this.#work = 0;
    this.#count = 0;
    if (mean > this.limitMs && this.#step < this.maxStep) {
      this.#step++;
      return this.#step;
    }
    return null;
  }
}
