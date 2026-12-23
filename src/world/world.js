import { Point } from '../geometry/point.js';
import { Segment } from '../geometry/segment.js';
import { Polygon } from '../geometry/polygon.js';
import { Envelope } from '../geometry/envelope.js';
import { add, boundsOverlap, distance, lerp, scale } from '../core/math.js';
import { createRng } from '../core/rng.js';

export const DEFAULT_PARAMS = Object.freeze({
  roadWidth: 100,
  roadRoundness: 10,
  buildingWidth: 150,
  buildingMinLength: 150,
  spacing: 50,
  treeSize: 160,
});

/**
 * Derived scenery for a road graph: road pieces, borders, buildings and trees.
 * Generation is deterministic for a given seed (the classic code used Math.random).
 */
export class World {
  constructor(graph, params = DEFAULT_PARAMS) {
    this.graph = graph;
    this.params = { ...DEFAULT_PARAMS, ...params };
    this.envelopes = [];
    this.roadBorders = [];
    this.laneGuides = [];
    this.buildings = []; // { base: Polygon, height }
    this.trees = []; // { center: Point, size }
  }

  /** Road pieces only (cheap): one rounded rectangle per graph segment. */
  generateRoads() {
    const { roadWidth, roadRoundness } = this.params;
    this.envelopes = this.graph.segments.map((s) => new Envelope(s, roadWidth, roadRoundness));
    return this.envelopes;
  }

  /** Union outline of all road pieces (expensive on big maps). */
  generateBorders() {
    if (!this.envelopes.length) this.generateRoads();
    const { roadWidth, roadRoundness } = this.params;
    const polys = this.graph.segments.map((s) => Envelope.polygonFor(s.p1, s.p2, roadWidth, roadRoundness));
    this.roadBorders = Polygon.union(polys);
    return this.roadBorders;
  }

  generateLaneGuides() {
    const { roadWidth, roadRoundness } = this.params;
    const polys = this.graph.segments.map((s) => Envelope.polygonFor(s.p1, s.p2, roadWidth / 2, roadRoundness));
    this.laneGuides = Polygon.union(polys);
    return this.laneGuides;
  }

  /** Full regeneration: roads, borders, buildings, trees. */
  generate(seed = 1) {
    this.generateRoads();
    this.generateBorders();
    this.generateDecor(seed);
    return this;
  }

  generateDecor(seed = 1) {
    const rng = createRng(seed);
    if (!this.envelopes.length) this.generateRoads();
    this.buildings = this.#generateBuildings(rng);
    this.trees = this.#generateTrees(rng);
    return this;
  }

  /** Compact decor for map files. */
  decorToJSON() {
    const r = (v) => Math.round(v * 10) / 10;
    return {
      buildings: this.buildings.map((b) => [...b.base.points.flatMap((p) => [r(p.x), r(p.y)]), Math.round(b.height)]),
      trees: this.trees.map((t) => [r(t.center.x), r(t.center.y)]),
    };
  }

  decorFromJSON(decor) {
    const size = this.params.treeSize;
    this.buildings = (decor?.buildings || []).map((arr) => {
      const pts = [];
      for (let i = 0; i + 1 < arr.length - 1; i += 2) pts.push(new Point(arr[i], arr[i + 1]));
      return { base: new Polygon(pts), height: arr[arr.length - 1] };
    });
    this.trees = (decor?.trees || []).map(([x, y]) => ({ center: new Point(x, y), size }));
    return this;
  }

  #generateBuildings(rng) {
    const { roadWidth, buildingWidth, spacing, roadRoundness, buildingMinLength } = this.params;
    const guidePolys = this.graph.segments.map((s) =>
      Envelope.polygonFor(s.p1, s.p2, roadWidth + buildingWidth + spacing * 2, roadRoundness),
    );
    const guides = Polygon.union(guidePolys).filter((seg) => seg.length() >= buildingMinLength);

    const supports = [];
    for (const seg of guides) {
      const len = seg.length() + spacing;
      const count = Math.floor(len / (buildingMinLength + spacing));
      if (count < 1) continue;
      const buildingLength = len / count - spacing;
      const dir = seg.directionVector();
      let q1 = seg.p1;
      let q2 = add(q1, scale(dir, buildingLength));
      supports.push(new Segment(q1, q2));
      for (let i = 2; i <= count; i++) {
        q1 = add(q2, scale(dir, spacing));
        q2 = add(q1, scale(dir, buildingLength));
        supports.push(new Segment(q1, q2));
      }
    }

    const bases = supports.map((seg) => Envelope.polygonFor(seg.p1, seg.p2, buildingWidth, 1));
    const eps = 0.001;
    for (let i = 0; i < bases.length - 1; i++) {
      for (let j = i + 1; j < bases.length; j++) {
        if (!boundsOverlap(bases[i].bounds, bases[j].bounds, spacing)) continue;
        if (bases[i].intersectsPoly(bases[j]) || bases[i].distanceToPoly(bases[j]) < spacing - eps) {
          bases.splice(j, 1);
          j--;
        }
      }
    }
    return bases.map((base) => ({ base, height: Math.round(rng.range(140, 280)) }));
  }

  #generateTrees(rng) {
    const { treeSize } = this.params;
    const pts = [
      ...this.graph.points,
      ...this.buildings.flatMap((b) => b.base.points),
    ];
    if (!pts.length) return [];
    const pad = this.params.roadWidth + treeSize;
    const left = Math.min(...pts.map((p) => p.x)) - pad;
    const right = Math.max(...pts.map((p) => p.x)) + pad;
    const top = Math.min(...pts.map((p) => p.y)) - pad;
    const bottom = Math.max(...pts.map((p) => p.y)) + pad;
    const illegal = [...this.buildings.map((b) => b.base), ...this.envelopes.map((e) => e.poly)];

    const trees = [];
    let tryCount = 0;
    while (tryCount < 100) {
      const p = new Point(lerp(left, right, rng.next()), lerp(bottom, top, rng.next()));
      let keep = true;
      let close = false;
      for (const poly of illegal) {
        const b = poly.bounds;
        if (p.x < b.minX - treeSize * 2 || p.x > b.maxX + treeSize * 2 || p.y < b.minY - treeSize * 2 || p.y > b.maxY + treeSize * 2) continue;
        if (poly.containsPoint(p) || poly.distanceToPoint(p) < treeSize / 2) {
          keep = false;
          break;
        }
        if (!close && poly.distanceToPoint(p) < treeSize * 2) close = true;
      }
      if (keep) {
        for (const t of trees) {
          if (distance(t.center, p) < treeSize) {
            keep = false;
            break;
          }
        }
      }
      if (keep && close) {
        trees.push({ center: p, size: treeSize });
        tryCount = 0;
      }
      tryCount++;
    }
    return trees;
  }
}
