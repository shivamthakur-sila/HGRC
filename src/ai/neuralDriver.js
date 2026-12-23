// "Classic brain" opponent: the pre-trained neural network from the original project
// (classic/saves/right_hand_rule.car, trained outside this repository) driving with the same
// two ray sensors and step activation as classic/network.js. It follows the right-hand wall,
// so it is slow and erratic on race tracks: an experimental personality, not a competitive AI.
import { getIntersection, lerp } from '../core/math.js';
import { CAR } from '../sim/car.js';

/** Weights and sensor setup copied from classic/saves/right_hand_rule.car (brain and sensorOptions). */
export const CLASSIC_BRAIN = Object.freeze({
  sensor: { rayCount: 2, rayLength: 350, raySpread: 0.8, rayOffset: -0.4 },
  levels: [
    {
      biases: [-0.9, -0.2, 0.9, -0.89],
      weights: [
        [-1, 0, 0, 0],
        [0, 0, 1, -1],
        [-1, -1, 0, 0],
      ],
    },
    {
      biases: [0.1, 0, 0, -0.2],
      weights: [
        [0.1, 0, 0, -0.1],
        [0.1, 0, 0, -0.1],
        [0, 0.1, 0, 0],
        [0, 0, 0.1, 0],
      ],
    },
  ],
  classicMaxSpeed: 480, // 8 px/frame at 60 frames/s
});

export function feedForward(inputs, brain) {
  let values = inputs;
  for (const level of brain.levels) {
    const out = [];
    for (let i = 0; i < level.biases.length; i++) {
      let sum = 0;
      for (let j = 0; j < values.length; j++) sum += values[j] * level.weights[j][i];
      out.push(sum > level.biases[i] ? 1 : 0);
    }
    values = out;
  }
  return values;
}

export function castRays(car, wallGrid, sensor = CLASSIC_BRAIN.sensor) {
  const readings = [];
  const rays = [];
  for (let i = 0; i < sensor.rayCount; i++) {
    const a = lerp(sensor.raySpread / 2, -sensor.raySpread / 2, sensor.rayCount === 1 ? 0.5 : i / (sensor.rayCount - 1)) + car.angle + sensor.rayOffset;
    const start = { x: car.x, y: car.y };
    const end = { x: car.x - Math.sin(a) * sensor.rayLength, y: car.y - Math.cos(a) * sensor.rayLength };
    let best = null;
    const mx = (start.x + end.x) / 2;
    const my = (start.y + end.y) / 2;
    for (const seg of wallGrid.query(mx, my, sensor.rayLength / 2 + 5)) {
      const hit = getIntersection(start, end, seg.p1, seg.p2);
      if (hit && (!best || hit.offset < best.offset)) best = hit;
    }
    readings.push(best);
    rays.push([start, end]);
  }
  return { readings, rays };
}

export class NeuralDriver {
  constructor(track, brain = CLASSIC_BRAIN) {
    this.track = track;
    this.brain = brain;
    this.lastRays = null;
    this.difficulty = 'classic';
  }

  decide(car) {
    const { readings, rays } = castRays(car, this.track.wallGrid, this.brain.sensor);
    this.lastRays = { rays, readings };
    const inputs = readings.map((r) => (r ? 1 - r.offset : 0)).concat([car.speed / this.brain.classicMaxSpeed]);
    const [forward, left, right, reverse] = feedForward(inputs, this.brain);
    return {
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      throttle: forward ? Math.min(1, CAR.maxSpeed / this.brain.classicMaxSpeed) : 0,
      brake: reverse ? 1 : 0,
      action: !!car.item,
      respawn: false,
    };
  }
}
