// OpenStreetMap (Overpass JSON) import. Fixes over the classic parser (KI-14):
// - one-way only from the real tags (oneway=yes/true/1, oneway=-1 reverses, roundabouts are one-way);
//   the classic code treated "oneway":"no" and lanes=1 as one-way
// - ways without tags or with unknown nodes are skipped instead of throwing
// - nodes are looked up through a Map instead of a linear search per node
import { Point } from '../geometry/point.js';
import { Segment } from '../geometry/segment.js';
import { degToRad, invLerp } from '../core/math.js';
import { Graph } from './graph.js';

export const UNITS_PER_METRE = 10; // the classic import's scale (osm.js:16)

/** Ways that are drivable roads (used when the pasted data contains other features too). */
const DRIVABLE = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
  'living_street', 'service', 'road',
]);

export function onewayDirection(tags = {}) {
  const v = String(tags.oneway ?? '').toLowerCase();
  if (v === 'yes' || v === 'true' || v === '1') return 1;
  if (v === '-1' || v === 'reverse') return -1;
  if (v === 'no' || v === 'false' || v === '0') return 0;
  if (tags.junction === 'roundabout' || tags.junction === 'circular') return 1;
  if (tags.highway === 'motorway') return 1;
  return 0;
}

/**
 * Parses Overpass JSON ({elements: [...]}) into a Graph in world units (y grows southwards).
 * Options: drivableOnly (default true) keeps only ways tagged as drivable highways when any way has a highway tag.
 */
export function parseOsm(data, { drivableOnly = true } = {}) {
  if (!data || !Array.isArray(data.elements)) throw new Error('Not Overpass JSON: missing "elements" array.');
  const nodes = data.elements.filter((e) => e.type === 'node' && typeof e.lat === 'number' && typeof e.lon === 'number');
  if (!nodes.length) throw new Error('No nodes with coordinates found.');
  let ways = data.elements.filter((e) => e.type === 'way' && Array.isArray(e.nodes));
  if (drivableOnly && ways.some((w) => w.tags?.highway)) ways = ways.filter((w) => DRIVABLE.has(w.tags?.highway));

  // a loop, not Math.min(...list): big imports would exceed the engine's argument limit
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const n of nodes) {
    if (n.lat < minLat) minLat = n.lat;
    if (n.lat > maxLat) maxLat = n.lat;
    if (n.lon < minLon) minLon = n.lon;
    if (n.lon > maxLon) maxLon = n.lon;
  }
  const deltaLat = maxLat - minLat || 1e-9;
  const deltaLon = maxLon - minLon || 1e-9;
  const height = deltaLat * 111000 * UNITS_PER_METRE;
  const width = (deltaLon / deltaLat) * height * Math.cos(degToRad((minLat + maxLat) / 2));

  const used = new Set(ways.flatMap((w) => w.nodes));
  const byId = new Map();
  const points = [];
  for (const n of nodes) {
    if (!used.has(n.id)) continue;
    const p = new Point(invLerp(minLon, maxLon, n.lon) * width, invLerp(maxLat, minLat, n.lat) * height);
    p.osmId = n.id;
    byId.set(n.id, p);
    points.push(p);
  }

  const segments = [];
  const seen = new Set();
  for (const way of ways) {
    const dir = onewayDirection(way.tags);
    for (let i = 1; i < way.nodes.length; i++) {
      let a = byId.get(way.nodes[i - 1]);
      let b = byId.get(way.nodes[i]);
      if (!a || !b || a === b) continue;
      if (dir === -1) [a, b] = [b, a];
      const key = dir ? `${a.osmId}>${b.osmId}` : [a.osmId, b.osmId].sort().join('-');
      if (seen.has(key)) continue;
      seen.add(key);
      segments.push(new Segment(a, b, dir !== 0));
    }
  }
  return {
    graph: new Graph(points, segments),
    bbox: { minLat, maxLat, minLon, maxLon },
    stats: { nodes: points.length, ways: ways.length, segments: segments.length, oneWay: segments.filter((s) => s.oneWay).length },
  };
}

/**
 * Overpass query for drivable roads. With no arguments it uses overpass-turbo's {{bbox}}
 * placeholder (the visible map area); otherwise pass south, west, north, east.
 */
export function overpassQuery(south, west, north, east) {
  const bbox = south === undefined ? '{{bbox}}' : `${south},${west},${north},${east}`;
  return `[out:json][timeout:25];
(
  way["highway"~"^(primary|secondary|tertiary|unclassified|residential|living_street|service)$"](${bbox});
);
(._;>;);
out body;`;
}
