// HGRC map file format, version 1 ("hgrc-map"). Map files are plain JSON data and are never
// executed (the classic .world files were JavaScript assignments loaded with <script>: KI-12).
import { Graph } from '../world/graph.js';
import { World, DEFAULT_PARAMS } from '../world/world.js';
import { Marking, MARKING_TYPES } from '../world/markings.js';

export const FORMAT = 'hgrc-map';
export const VERSION = 1;

export const LIMITS = Object.freeze({
  points: 50000,
  segments: 100000,
  markings: 5000,
  buildings: 20000,
  trees: 30000,
  waypoints: 200,
  text: 2000,
  coord: 1e7,
  laps: 20,
});

const META_KEYS = ['name', 'description', 'author', 'source', 'license', 'attribution', 'created'];
const PARAM_KEYS = Object.keys(DEFAULT_PARAMS);

/**
 * Checks a parsed JSON value against the v1 format. Returns { ok, errors, warnings }.
 * Structural checks only; route reachability is checked by buildTrack (track.js).
 */
export function validateMap(data) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMITS.coord;

  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['Map must be a JSON object.'], warnings };
  if (data.format !== FORMAT) err(`"format" must be "${FORMAT}".`);
  if (data.version !== VERSION) err(`Unsupported "version" ${JSON.stringify(data.version)} (expected ${VERSION}).`);
  if (typeof data.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(data.id)) err('"id" must be 1-64 chars of a-z, 0-9 and "-".');

  const meta = data.meta;
  if (!meta || typeof meta !== 'object') err('"meta" object is required.');
  else {
    if (typeof meta.name !== 'string' || !meta.name.trim()) err('"meta.name" is required.');
    for (const k of META_KEYS) {
      if (meta[k] !== undefined && (typeof meta[k] !== 'string' || meta[k].length > LIMITS.text)) err(`"meta.${k}" must be a string up to ${LIMITS.text} chars.`);
    }
    if (/openstreetmap|osm/i.test(meta.source || '') && !meta.attribution) warnings.push('OSM-derived maps should carry an attribution (ODbL): "© OpenStreetMap contributors".');
  }

  if (data.params !== undefined) {
    if (typeof data.params !== 'object' || !data.params) err('"params" must be an object.');
    else for (const [k, v] of Object.entries(data.params)) {
      if (!PARAM_KEYS.includes(k)) warnings.push(`Unknown param "${k}" ignored.`);
      else if (!isNum(v) || v <= 0 || v > 5000) err(`"params.${k}" must be a positive number.`);
    }
  }

  const g = data.graph;
  let pointCount = 0;
  if (!g || !Array.isArray(g.points) || !Array.isArray(g.segments)) err('"graph" needs "points" and "segments" arrays.');
  else {
    pointCount = g.points.length;
    if (pointCount > LIMITS.points) err(`Too many points (${pointCount} > ${LIMITS.points}).`);
    if (g.segments.length > LIMITS.segments) err(`Too many segments (${g.segments.length} > ${LIMITS.segments}).`);
    g.points.forEach((p, i) => {
      if (!Array.isArray(p) || p.length !== 2 || !isNum(p[0]) || !isNum(p[1])) err(`graph.points[${i}] must be [x, y].`);
    });
    g.segments.forEach((s, i) => {
      const okIdx = (v) => Number.isInteger(v) && v >= 0 && v < pointCount;
      if (!Array.isArray(s) || s.length < 2 || s.length > 3 || !okIdx(s[0]) || !okIdx(s[1]) || s[0] === s[1] || (s.length === 3 && s[2] !== 0 && s[2] !== 1)) {
        err(`graph.segments[${i}] must be [i, j] or [i, j, 1] with valid, distinct point indexes.`);
      }
    });
    if (errors.length > 20) errors.length = 20;
  }

  if (data.markings !== undefined) {
    if (!Array.isArray(data.markings) || data.markings.length > LIMITS.markings) err('"markings" must be an array (max ' + LIMITS.markings + ').');
    else data.markings.forEach((m, i) => {
      const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(isNum);
      if (!m || !MARKING_TYPES.includes(m.type) || !pair(m.center) || !pair(m.dir) || !isNum(m.width) || !isNum(m.height) || m.width <= 0 || m.height <= 0) {
        err(`markings[${i}] is invalid.`);
      }
    });
  }

  const t = data.track;
  if (!t || typeof t !== 'object') err('"track" object is required.');
  else {
    if (t.type !== 'circuit' && t.type !== 'sprint') err('"track.type" must be "circuit" or "sprint".');
    if (t.type === 'circuit' && (!Number.isInteger(t.laps) || t.laps < 1 || t.laps > LIMITS.laps)) err(`"track.laps" must be 1-${LIMITS.laps}.`);
    if (!Array.isArray(t.waypoints) || t.waypoints.length < 2 || t.waypoints.length > LIMITS.waypoints) err('"track.waypoints" needs 2+ point indexes.');
    else t.waypoints.forEach((w, i) => {
      if (!Number.isInteger(w) || w < 0 || w >= pointCount) err(`track.waypoints[${i}] is not a valid point index.`);
    });
  }

  if (data.decor !== undefined) {
    const d = data.decor;
    if (!d || typeof d !== 'object') err('"decor" must be an object.');
    else {
      if (d.buildings && (!Array.isArray(d.buildings) || d.buildings.length > LIMITS.buildings)) err('"decor.buildings" invalid or too many.');
      else (d.buildings || []).forEach((b, i) => {
        if (!Array.isArray(b) || b.length < 7 || b.length % 2 === 0 || !b.every(isNum)) err(`decor.buildings[${i}] must be [x1,y1,...,xn,yn,height].`);
      });
      if (d.trees && (!Array.isArray(d.trees) || d.trees.length > LIMITS.trees)) err('"decor.trees" invalid or too many.');
      else (d.trees || []).forEach((tr, i) => {
        if (!Array.isArray(tr) || tr.length !== 2 || !tr.every(isNum)) err(`decor.trees[${i}] must be [x, y].`);
      });
    }
  }
  if (data.seed !== undefined && !Number.isInteger(data.seed)) err('"seed" must be an integer.');
  if (errors.length > 50) errors.length = 50;
  return { ok: errors.length === 0, errors, warnings };
}

/** Parses JSON text safely (no eval) and validates it. Throws with all messages on failure. */
export function parseMapText(text) {
  if (typeof text !== 'string') throw new Error('Map text must be a string.');
  if (text.length > 50 * 1024 * 1024) throw new Error('Map file is larger than 50 MB.');
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('Not valid JSON: ' + e.message);
  }
  const v = validateMap(data);
  if (!v.ok) throw new Error('Invalid map:\n- ' + v.errors.join('\n- '));
  return data;
}

/**
 * Turns validated map data into runtime objects: { data, meta, params, graph, world, markings, trackSpec }.
 * Decor is taken from the file when present, otherwise generated from the seed (deterministic).
 */
export function loadMap(data, { generateDecor = true } = {}) {
  const v = validateMap(data);
  if (!v.ok) throw new Error('Invalid map:\n- ' + v.errors.join('\n- '));
  const params = { ...DEFAULT_PARAMS, ...(data.params || {}) };
  const graph = Graph.fromJSON(data.graph);
  const world = new World(graph, params);
  world.generateRoads();
  if (data.decor) world.decorFromJSON(data.decor);
  else if (generateDecor) world.generateDecor(data.seed ?? 1);
  const markings = (data.markings || []).map((m) => Marking.fromJSON(m));
  return { data, meta: data.meta, params, graph, world, markings, trackSpec: { ...data.track } };
}

/** Builds a v1 map object from runtime pieces. */
export function serializeMap({ id, meta, params, graph, markings = [], track, world = null, seed }) {
  const out = {
    format: FORMAT,
    version: VERSION,
    id,
    meta: { ...meta },
    params: { ...params },
    graph: graph.toJSON(),
    markings: markings.map((m) => (m.toJSON ? m.toJSON() : m)),
    track: { ...track },
  };
  if (world && (world.buildings.length || world.trees.length)) out.decor = world.decorToJSON();
  if (seed !== undefined) out.seed = seed;
  return out;
}

export function slugify(name) {
  return (
    String(name || 'map')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'map'
  );
}
