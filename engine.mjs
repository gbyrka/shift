export const SHIFT_SECONDS = 12;
export const STEP_SECONDS = 1 / 60;
export const PLAYER_RADIUS = 12;
export const PLAYER_SPEED = 166;

const SHIFT_FRAMES = Math.round(SHIFT_SECONDS / STEP_SECONDS);
const STREET_EDGE = 20;

function wall(x, y, width, height, kind) {
  return {x, y, width, height, kind};
}

export const LEVEL = {
  width: 1040,
  height: 600,
  spawn: {x: 112, y: 302},
  pads: [
    {x: 244, y: 143, radius: 28},
    {x: 534, y: 465, radius: 28},
  ],
  relay: {x: 920, y: 173, radius: 32},
  gates: [
    {x: 349, y: 243, width: 29, height: 91},
    {x: 658, y: 345, width: 29, height: 93},
  ],
  walls: [
    wall(349, 0, 29, 243, 'barrier'),
    wall(349, 334, 29, 266, 'barrier'),
    wall(658, 0, 29, 345, 'barrier'),
    wall(658, 438, 29, 162, 'barrier'),
    wall(72, 72, 82, 123, 'building'),
    wall(133, 393, 145, 141, 'building'),
    wall(448, 85, 141, 117, 'building'),
    wall(471, 225, 108, 76, 'building'),
    wall(422, 507, 168, 45, 'building'),
    wall(742, 72, 112, 103, 'building'),
    wall(806, 416, 173, 120, 'building'),
  ],
};

function clamp(value, lower, upper) {
  return Math.max(lower, Math.min(upper, value));
}

function containsPoint(target, point) {
  const dx = point.x - target.x;
  const dy = point.y - target.y;
  return dx * dx + dy * dy <= target.radius * target.radius;
}

function overlapsWall(point, wall) {
  const dx = point.x - clamp(point.x, wall.x, wall.x + wall.width);
  const dy = point.y - clamp(point.y, wall.y, wall.y + wall.height);
  return dx * dx + dy * dy < PLAYER_RADIUS * PLAYER_RADIUS;
}

export class Game {
  constructor() {
    this.level = LEVEL;
    this.reset();
  }

  get elapsed() {
    return this.frame * STEP_SECONDS;
  }

  get canCommit() {
    const pad = this.level.pads[this.stage];
    return this.status === 'playing' && Boolean(pad && containsPoint(pad, this.player));
  }

  reset() {
    this.stage = 0;
    this.attempts = 0;
    this.retries = 0;
    this.traces = [];
    this.prepareShift();
  }

  prepareShift() {
    this.frame = 0;
    this.status = 'ready';
    this.player = {...this.level.spawn};
    this.playerTrail = [this.player];
    this.updateGhosts();
    this.updateCircuits();
  }

  retry(stage = this.stage) {
    if (!Number.isInteger(stage) || stage < 0 || stage > this.stage) return false;
    this.retries += 1;
    this.traces.length = stage;
    this.stage = stage;
    this.prepareShift();
    return true;
  }

  start() {
    if (this.status !== 'ready') return false;
    this.status = 'playing';
    this.attempts += 1;
    return true;
  }

  updateGhosts() {
    this.ghosts = this.traces.map(trace => trace[this.frame]);
  }

  updateCircuits() {
    this.activePads = this.level.pads.map(pad =>
      containsPoint(pad, this.player) || this.ghosts.some(ghost => containsPoint(pad, ghost)));
    this.openGates = [this.activePads[0], this.activePads.every(Boolean)];
  }

  move(input) {
    const dx = input.x || 0;
    const dy = input.y || 0;
    const distance = Math.hypot(dx, dy);
    if (!distance || !Number.isFinite(distance)) return;

    const scale = PLAYER_SPEED * STEP_SECONDS / Math.max(distance, 1);
    // Let a player already in a doorway clear it when a past self leaves a pad.
    const gates = this.level.gates.filter((gate, index) =>
      !this.openGates[index] && !overlapsWall(this.player, gate));
    const blocked = point => this.level.walls.some(wall => overlapsWall(point, wall)) ||
      gates.some(gate => overlapsWall(point, gate));

    const margin = STREET_EDGE + PLAYER_RADIUS;
    const alongX = {...this.player, x: clamp(this.player.x + dx * scale, margin, this.level.width - margin)};
    if (!blocked(alongX)) this.player = alongX;

    const alongY = {...this.player, y: clamp(this.player.y + dy * scale, margin, this.level.height - margin)};
    if (!blocked(alongY)) this.player = alongY;
  }

  step(input = {}) {
    if (this.status !== 'playing') return;

    this.frame += 1;
    this.updateGhosts();
    this.updateCircuits();
    this.move(input);
    this.updateCircuits();
    this.playerTrail.push(this.player);

    if (this.stage === this.level.pads.length && this.openGates.every(Boolean) &&
        containsPoint(this.level.relay, this.player)) {
      this.status = 'won';
    } else if (this.frame === SHIFT_FRAMES && !this.commit()) {
      this.status = 'timeout';
    }
  }

  commit() {
    if (!this.canCommit) return false;

    // The operator stays at the pad for the remaining frames of this recording.
    const remaining = SHIFT_FRAMES + 1 - this.playerTrail.length;
    this.traces.push(this.playerTrail.concat(Array(remaining).fill(this.player)));
    this.stage += 1;
    this.prepareShift();
    return true;
  }
}
