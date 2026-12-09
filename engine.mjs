export const SHIFT_SECONDS = 12;
export const STEP_SECONDS = 1 / 60;
export const PLAYER_RADIUS = 12;
export const PLAYER_SPEED = 166;

const STREET_EDGE = 20;

function wall(x, y, width, height, kind) {
  return {x, y, width, height, kind};
}

export const LEVEL = {
  id: 'first-light',
  recordKey: '1',
  title: 'First Light',
  duration: SHIFT_SECONDS,
  width: 1040,
  height: 600,
  spawn: {x: 112, y: 302},
  pads: [
    {x: 244, y: 143, radius: 28, label: 'A', owner: 0},
    {x: 534, y: 465, radius: 28, label: 'B', owner: 1},
  ],
  relay: {x: 920, y: 173, radius: 32},
  gates: [
    {x: 349, y: 243, width: 29, height: 91, label: 'A', requires: [0]},
    {x: 658, y: 345, width: 29, height: 93, label: 'B', requires: [0, 1]},
  ],
  recordings: [{steps: [{pad: 0}]}, {steps: [{pad: 1}], gates: [0]}],
  relayRequires: [0, 1],
  sharedPads: true,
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

function pad(x, y, label, owner) {
  return {x, y, radius: 28, label, owner};
}

function gate(x, y, height, label, requires) {
  return {x, y, width: 28, height, label, requires};
}

function districtWalls(gates, buildings) {
  return [
    ...gates.flatMap(({x, y, width, height}) => [
      wall(x, 0, width, y, 'barrier'),
      wall(x, y + height, width, LEVEL.height - y - height, 'barrier'),
    ]),
    ...buildings.map(([x, y, width, height]) => wall(x, y, width, height, 'building')),
  ];
}

const handoffGates = [
  gate(330, 254, 96, '01', [0]),
  gate(580, 346, 92, '02', [1]),
  gate(860, 252, 98, '03', [2]),
];

const synchronyGates = [
  gate(330, 254, 96, '01', [0]),
  gate(550, 344, 96, '02', [2]),
  gate(707, 188, 98, '03', [1]),
  gate(863, 322, 102, '04', [3]),
];

export const LEVELS = [
  LEVEL,
  {
    id: 'handoff',
    recordKey: '2',
    title: 'Handoff',
    duration: 15,
    width: LEVEL.width,
    height: LEVEL.height,
    spawn: LEVEL.spawn,
    pads: [pad(226, 158, 'A1', 0), pad(220, 452, 'A2', 0), pad(744, 176, 'B', 1)],
    relay: {x: 959, y: 307, radius: 32},
    gates: handoffGates,
    recordings: [{steps: [{pad: 0, hold: 1.8}, {pad: 1}]}, {steps: [{pad: 2}], gates: [0, 1]}],
    relayRequires: [1, 2],
    walls: districtWalls(handoffGates, [
      [69, 72, 81, 118], [61, 381, 104, 151],
      [403, 82, 120, 130], [417, 457, 111, 76],
      [627, 79, 61, 101], [754, 425, 65, 110],
      [920, 63, 76, 128], [920, 409, 76, 118],
    ]),
  },
  {
    id: 'synchrony',
    recordKey: '3',
    title: 'Synchrony',
    duration: 17,
    width: LEVEL.width,
    height: LEVEL.height,
    spawn: LEVEL.spawn,
    pads: [pad(226, 158, 'A1', 0), pad(220, 452, 'A2', 0), pad(436, 375, 'B1', 1), pad(463, 148, 'B2', 1)],
    relay: {x: 962, y: 225, radius: 32},
    gates: synchronyGates,
    recordings: [
      {steps: [{pad: 0, hold: 1.8}, {pad: 1}]},
      {steps: [{pad: 2, hold: 1.8}, {pad: 3}], gates: [0]},
    ],
    relayRequires: [1, 3],
    walls: districtWalls(synchronyGates, [
      [70, 74, 81, 100], [59, 382, 108, 151],
      [393, 466, 107, 78], [411, 61, 93, 37],
      [613, 68, 61, 105], [599, 464, 72, 80],
      [748, 69, 72, 97], [753, 474, 72, 69],
      [928, 449, 66, 94], [932, 67, 59, 85],
    ]),
  },
];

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
  constructor(levelIndex = 0) {
    if (!this.selectLevel(levelIndex)) this.selectLevel(0);
  }

  selectLevel(levelIndex) {
    if (!Number.isInteger(levelIndex) || !LEVELS[levelIndex]) return false;
    this.level = LEVELS[levelIndex];
    this.levelIndex = levelIndex;
    this.shiftFrames = Math.round(this.level.duration / STEP_SECONDS);
    this.reset();
    return true;
  }

  get elapsed() {
    return this.frame * STEP_SECONDS;
  }

  get runTime() {
    return (this.recordedFrames.reduce((total, frame) => total + frame, this.frame)) * STEP_SECONDS;
  }

  get targetPad() {
    return this.level.recordings[this.stage]?.steps[this.routeStep].pad ?? null;
  }

  get holdProgress() {
    return this.holdFrames * STEP_SECONDS;
  }

  get targetProgress() {
    const hold = this.level.recordings[this.stage]?.steps[this.routeStep].hold;
    return hold ? Math.min(1, this.holdProgress / hold) : 0;
  }

  get canCommit() {
    const recording = this.level.recordings[this.stage];
    return this.status === 'playing' && Boolean(recording &&
      this.routeStep === recording.steps.length - 1 &&
      (recording.gates ?? []).every(index => this.crossedGates[index]) &&
      containsPoint(this.level.pads[this.targetPad], this.player));
  }

  reset() {
    this.stage = 0;
    this.attempts = 0;
    this.retries = 0;
    this.traces = [];
    this.recordedFrames = [];
    this.echoStepFrames = [];
    this.prepareShift();
  }

  prepareShift() {
    this.frame = 0;
    this.status = 'ready';
    this.player = {...this.level.spawn};
    this.playerTrail = [this.player];
    this.crossedGates = this.level.gates.map(() => false);
    this.routeStep = 0;
    this.holdFrames = 0;
    this.stepFrames = [0];
    this.updateGhosts();
    this.updateCircuits();
  }

  retry(stage = this.stage) {
    if (!Number.isInteger(stage) || stage < 0 || stage > this.stage) return false;
    this.retries += 1;
    this.traces.length = stage;
    this.recordedFrames.length = stage;
    this.echoStepFrames.length = stage;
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
    this.activePads = this.level.pads.map((pad, index) => {
      if (this.level.sharedPads) {
        return containsPoint(pad, this.player) || this.ghosts.some(ghost => containsPoint(pad, ghost));
      }

      const {owner} = pad;
      const point = owner === this.stage ? this.player : this.ghosts[owner];
      if (!point || !containsPoint(pad, point)) return false;

      // Replaying the route must preserve the frame on which its next pad became usable.
      const stepFrames = owner === this.stage ? this.stepFrames : this.echoStepFrames[owner];
      const stepIndex = this.level.recordings[owner].steps.findIndex(step => step.pad === index);
      return this.frame >= stepFrames[stepIndex];
    });
    this.openGates = this.level.gates.map(gate => gate.requires.every(index => this.activePads[index]));
  }

  updateRoute() {
    this.level.gates.forEach((gate, index) => {
      // Each gate is the only opening in a wall spanning the whole district.
      if (this.player.x - PLAYER_RADIUS >= gate.x + gate.width) this.crossedGates[index] = true;
    });

    const step = this.level.recordings[this.stage]?.steps[this.routeStep];
    if (!step?.hold) return;
    if (!containsPoint(this.level.pads[step.pad], this.player)) {
      this.holdFrames = 0;
      return;
    }

    this.holdFrames += 1;
    if (this.holdProgress >= step.hold) {
      this.routeStep += 1;
      this.stepFrames.push(this.frame);
      this.holdFrames = 0;
    }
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
    this.updateRoute();
    this.updateCircuits();
    this.playerTrail.push(this.player);

    if (this.stage === this.level.recordings.length && this.crossedGates.every(Boolean) &&
        this.level.relayRequires.every(index => this.activePads[index]) &&
        containsPoint(this.level.relay, this.player)) {
      this.status = 'won';
    } else if (this.frame === this.shiftFrames && !this.commit()) {
      this.status = 'timeout';
    }
  }

  commit() {
    if (!this.canCommit) return false;

    // The operator stays at the pad for the remaining frames of this recording.
    const remaining = this.shiftFrames + 1 - this.playerTrail.length;
    this.traces.push(this.playerTrail.concat(Array(remaining).fill(this.player)));
    this.recordedFrames.push(this.frame);
    this.echoStepFrames.push(this.stepFrames);
    this.stage += 1;
    this.prepareShift();
    return true;
  }
}
