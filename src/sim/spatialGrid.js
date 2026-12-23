// Uniform grid over line segments, so collision and sensor queries only look at nearby walls
// (the classic code tested every border every frame).
export class SegmentGrid {
  constructor(segments, cellSize = 200) {
    this.cell = cellSize;
    this.cells = new Map();
    this.segments = segments;
    segments.forEach((s, idx) => {
      const x0 = Math.floor(Math.min(s.p1.x, s.p2.x) / cellSize);
      const x1 = Math.floor(Math.max(s.p1.x, s.p2.x) / cellSize);
      const y0 = Math.floor(Math.min(s.p1.y, s.p2.y) / cellSize);
      const y1 = Math.floor(Math.max(s.p1.y, s.p2.y) / cellSize);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const k = key(cx, cy);
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, (list = []));
          list.push(idx);
        }
      }
    });
    this._stamp = new Uint32Array(segments.length);
    this._tick = 0;
  }

  /** Segments whose cells overlap the box [x-r, x+r] x [y-r, y+r]. */
  query(x, y, r) {
    const c = this.cell;
    const out = [];
    this._tick = (this._tick + 1) >>> 0;
    if (this._tick === 0) {
      this._stamp.fill(0);
      this._tick = 1;
    }
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c);
    const y1 = Math.floor((y + r) / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const list = this.cells.get(key(cx, cy));
        if (!list) continue;
        for (const idx of list) {
          if (this._stamp[idx] === this._tick) continue;
          this._stamp[idx] = this._tick;
          out.push(this.segments[idx]);
        }
      }
    }
    return out;
  }
}

const key = (cx, cy) => cx * 73856093 + cy * 19349663;
