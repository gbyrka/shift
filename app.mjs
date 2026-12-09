import { Game, SHIFT_SECONDS, STEP_SECONDS } from './engine.mjs';
import { createRenderer } from './renderer.mjs';

const game = new Game();
const view = document.getElementById('viewport');
const renderer = createRenderer(document.getElementById('city'), game.level);
const consolePanel = document.querySelector('.console');

const soundButton = document.getElementById('sound');
const soundState = document.getElementById('sound-state');
const helpButton = document.getElementById('help');
const instructions = document.getElementById('instructions');
const network = document.getElementById('network');
const networkLabel = document.getElementById('network-label');
const boardBanner = document.getElementById('board-banner');
const bannerTitle = document.getElementById('banner-title');
const boardTimer = document.getElementById('board-timer');
const shiftNumber = document.getElementById('shift-index');
const time = document.getElementById('time');
const timeFill = document.getElementById('time-fill');
const objectives = Array.from(document.querySelectorAll('.objective'), element => ({
  element,
  state: element.querySelector('.objective-state'),
}));
const echoTiming = document.getElementById('echo-timing');
const timingRows = Array.from(echoTiming.querySelectorAll('.timing-row'), element => ({
  element,
  fill: element.querySelector('.timing-track i'),
  label: element.querySelector('.timing-label'),
}));
const briefTitle = document.getElementById('brief-title');
const briefBody = document.getElementById('brief-body');
const primary = document.getElementById('primary');
const pauseButton = document.getElementById('pause');
const retryButton = document.getElementById('retry');
const rewindButton = document.getElementById('rewind');
const restartButton = document.getElementById('restart');
const touchPrimary = document.getElementById('touch-primary');
const touchRetry = document.getElementById('touch-retry');
const touchPause = document.getElementById('touch-pause');
const touchObjective = document.getElementById('touch-objective');
const directionButtons = [...document.querySelectorAll('[data-direction]')];

const keyDirections = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};
const pressedKeys = new Set();
const pointers = new Map();

const briefings = [
  {
    title: 'Make the first move.',
    ready: 'Stand on Switch A to record an echo that can hold the first gate open on your next shift.',
    playing: 'Find Switch A, then lock your echo while standing on it.',
    short: 'Head to Switch A.',
  },
  {
    title: 'Follow your first echo.',
    ready: 'Echo A will replay your route. When it opens Gate A, head through to Switch B.',
    playing: 'Pass through Gate A when it opens, then lock your echo on Switch B.',
    short: 'Get past Gate A to Switch B.',
  },
  {
    title: 'Bring the city back.',
    ready: 'With both echoes holding their switches, cross Gate B and reach the main relay.',
    playing: 'Cross both gates and step onto the relay.',
    short: 'Cross both gates to the relay.',
  },
];

let paused = false;
let lastFrame;
let accumulator = 0;
let interfaceKey = '';
let soundOn = false;
let audioContext;
let clockText = '';

const notes = {
  start: [[220, 0, .13], [330, .07, .16]],
  gate: [[441, 0, .13], [554, .06, .16]],
  lock: [[300, 0, .23], [440, .08, .24], [660, .16, .29]],
  timeout: [[260, 0, .22], [165, .11, .26]],
  won: [[220, 0, .57], [330, .11, .56], [440, .23, .62], [554, .35, .63], [660, .48, .72]],
};

function playSound(name) {
  if (!soundOn || audioContext?.state !== 'running') return;
  const now = audioContext.currentTime;
  for (const [frequency, delay, duration] of notes[name]) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = now + delay;
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.001, start);
    gain.gain.exponentialRampToValueAtTime(.075, start + .025);
    gain.gain.exponentialRampToValueAtTime(.001, start + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
}

function clearInput() {
  pressedKeys.clear();
  pointers.clear();
  for (const button of directionButtons) delete button.dataset.held;
}

function readDirection() {
  const directions = new Set(pointers.values());
  for (const code of pressedKeys) directions.add(keyDirections[code]);
  return {
    x: Number(directions.has('right')) - Number(directions.has('left')),
    y: Number(directions.has('down')) - Number(directions.has('up')),
  };
}

function stateName() {
  return paused ? 'paused' : game.status;
}

function updateReadout() {
  const remaining = Math.max(0, SHIFT_SECONDS - game.elapsed);
  const nextClockText = (Math.ceil(remaining * 10) / 10).toFixed(1);
  if (nextClockText !== clockText) {
    clockText = nextClockText;
    time.textContent = clockText;
    boardTimer.textContent = clockText + ' s';
    timeFill.style.transform = `scaleX(${remaining / SHIFT_SECONDS})`;
    consolePanel.dataset.urgent = String(remaining <= 3 && game.status !== 'won');
  }
}

function updateEchoTiming() {
  echoTiming.hidden = game.traces.length === 0;
  for (const [index, row] of timingRows.entries()) {
    const trace = game.traces[index];
    row.element.hidden = !trace;
    if (!trace) continue;
    const pad = game.level.pads[index];
    let frame = trace.length - 1;
    while (frame > 0) {
      const point = trace[frame - 1];
      if ((point.x - pad.x) ** 2 + (point.y - pad.y) ** 2 > pad.radius ** 2) break;
      frame--;
    }
    const arrival = frame * STEP_SECONDS;
    row.fill.style.left = `${arrival / SHIFT_SECONDS * 100}%`;
    row.label.textContent = `${arrival.toFixed(1)} s`;
  }
}

function updateInterface() {
  updateReadout();
  const status = stateName();
  const { stage, canCommit } = game;
  const key = [status, stage, canCommit, game.openGates.join(), game.attempts, game.retries].join('|');
  if (key === interfaceKey) return;
  interfaceKey = key;

  const playing = status === 'playing';
  const won = status === 'won';
  const ready = status === 'ready';
  const shift = stage + 1;
  const briefing = briefings[stage];
  view.dataset.state = status;
  view.dataset.stage = String(shift);
  shiftNumber.textContent = String(shift).padStart(2, '0');
  network.dataset.status = won ? 'online' : 'offline';
  networkLabel.textContent = won ? 'Power restored' : 'Blackout';

  for (const [index, objective] of objectives.entries()) {
    const locked = index < stage;
    const active = index === stage && !won;
    const powered = won || (playing && Boolean(game.openGates[index]));
    objective.element.toggleAttribute('data-locked', locked);
    objective.element.toggleAttribute('data-powered', powered);
    if (active) objective.element.setAttribute('aria-current', 'step');
    else objective.element.removeAttribute('aria-current');
    objective.state.textContent = won ? 'Online' : powered ? 'Active' : locked ? 'Recorded' : active ? 'Next' : 'Waiting';
  }

  updateEchoTiming();

  let title = briefing.title;
  let description = ready ? briefing.ready : briefing.playing;
  let short = briefing.short;
  let action = `Start shift ${shift}`;
  let banner = '';

  if (playing) {
    if (canCommit) {
      title = 'Echo ready to lock.';
      description = 'Lock it here so it holds the switch for the rest of the shift.';
      short = 'Lock your echo here.';
      action = 'Lock echo';
    } else {
      action = stage === 2 ? 'Reach the relay' : `Find Switch ${stage === 0 ? 'A' : 'B'}`;
    }
  } else if (status === 'paused') {
    title = 'Shift paused.';
    description = 'Resume to pick up where you left off.';
    short = 'Shift paused.';
    action = 'Resume shift';
    banner = 'Paused';
  } else if (status === 'timeout') {
    title = 'Time ran out.';
    description = stage === 0 ? 'Try another route to Switch A.' :
      'Retry this shift, or redo the previous one to have its echo reach the switch sooner.';
    short = 'Time ran out.';
    action = 'Retry shift';
    banner = 'Time’s up';
  } else if (won) {
    title = 'The city is back online.';
    description = `Your team brought the grid back in ${(2 * SHIFT_SECONDS + game.elapsed).toFixed(1)} seconds of shift time.`;
    short = 'Power restored.';
    action = 'Play again';
    banner = 'Power restored';
  }

  briefTitle.textContent = title;
  briefBody.textContent = description;
  touchObjective.textContent = short;
  primary.textContent = touchPrimary.textContent = action;
  primary.disabled = touchPrimary.disabled = playing && !canCommit;
  pauseButton.disabled = touchPause.disabled = !playing && !paused;
  touchPause.textContent = paused ? 'Resume' : 'Pause';
  pauseButton.dataset.paused = String(paused);
  pauseButton.setAttribute('aria-label', paused ? 'Resume game' : 'Pause game');
  pauseButton.title = paused ? 'Resume (Esc)' : 'Pause (Esc)';
  const canRetry = playing || paused;
  retryButton.disabled = touchRetry.disabled = !canRetry;
  rewindButton.hidden = stage === 0 || playing || won;
  restartButton.disabled = stage === 0 && ready;
  for (const button of directionButtons) button.disabled = !playing;
  bannerTitle.textContent = banner;
  boardBanner.hidden = !banner;
}

function focusBoard() {
  view.focus({ preventScroll: true });
}

function syncAction(sound) {
  clearInput();
  accumulator = 0;
  if (sound) playSound(sound);
  updateInterface();
  focusBoard();
}

function act() {
  switch (stateName()) {
    case 'ready':
      game.start();
      syncAction('start');
      break;
    case 'playing':
      if (game.commit()) syncAction('lock');
      break;
    case 'paused':
      paused = false;
      syncAction();
      break;
    case 'timeout':
      retry();
      break;
    case 'won':
      reset();
      break;
  }
}

function retry(stage = game.stage) {
  paused = false;
  game.retry(stage);
  syncAction();
}

function reset() {
  paused = false;
  game.reset();
  syncAction();
}

function pause() {
  if (game.status !== 'playing' || paused) return;
  paused = true;
  clearInput();
  accumulator = 0;
  updateInterface();
}

function togglePause() {
  if (paused) act();
  else pause();
}

for (const button of [primary, touchPrimary]) button.addEventListener('click', act);
for (const button of [retryButton, touchRetry]) button.addEventListener('click', () => retry());
rewindButton.addEventListener('click', () => retry(game.stage - 1));
restartButton.addEventListener('click', reset);
for (const button of [pauseButton, touchPause]) button.addEventListener('click', togglePause);

helpButton.addEventListener('click', () => {
  pause();
  instructions.showModal();
});

soundButton.addEventListener('click', async () => {
  soundOn = !soundOn;
  if (soundOn) {
    try {
      audioContext ??= new AudioContext();
      await audioContext.resume();
      playSound('gate');
    } catch {
      soundOn = false;
    }
  }
  soundButton.setAttribute('aria-pressed', String(soundOn));
  soundState.textContent = soundOn ? 'on' : 'off';
});

window.addEventListener('keydown', event => {
  if (instructions.open || event.altKey || event.ctrlKey || event.metaKey) return;
  if (keyDirections[event.code]) {
    if (stateName() === 'playing') {
      event.preventDefault();
      pressedKeys.add(event.code);
    }
    return;
  }
  if (event.repeat) return;
  if (event.code === 'Space' && !event.target.closest?.('button')) {
    event.preventDefault();
    act();
  } else if (event.code === 'Escape' || event.code === 'KeyP') {
    event.preventDefault();
    togglePause();
  } else if (event.code === 'KeyR' && (game.status === 'playing' || game.status === 'timeout')) {
    event.preventDefault();
    retry();
  }
});
window.addEventListener('keyup', event => pressedKeys.delete(event.code));
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});

for (const button of directionButtons) {
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || stateName() !== 'playing') return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, button.dataset.direction);
    button.dataset.held = 'true';
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, event => {
      pointers.delete(event.pointerId);
      if (![...pointers.values()].includes(button.dataset.direction)) delete button.dataset.held;
    });
  }
}

function tick(now) {
  const seconds = lastFrame === undefined ? 0 : (now - lastFrame) / 1000;
  lastFrame = now;
  if (stateName() === 'playing') {
    const previousGates = game.openGates;
    const previousStage = game.stage;
    const direction = readDirection();
    accumulator += Math.min(seconds, .1);
    while (accumulator >= STEP_SECONDS && game.status === 'playing') {
      game.step(direction);
      accumulator -= STEP_SECONDS;
    }
    if (game.status !== 'playing') {
      clearInput();
      accumulator = 0;
      if (game.status === 'won') playSound('won');
      else if (game.status === 'timeout') playSound('timeout');
      else if (game.stage !== previousStage) playSound('lock');
    } else if (game.openGates.some((open, index) => open && !previousGates[index])) {
      playSound('gate');
    }
    updateInterface();
  }
  renderer.draw(game, now);
  requestAnimationFrame(tick);
}

updateInterface();
requestAnimationFrame(tick);
