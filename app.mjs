import { Game, LEVELS, STEP_SECONDS } from './engine.mjs?v=2';
import { createRenderer } from './renderer.mjs?v=2';

const game = new Game();
const view = document.getElementById('viewport');
const renderer = createRenderer(document.getElementById('city'), game.level);
const consolePanel = document.querySelector('.console');
const levelSelect = document.getElementById('level-select');
const boardName = document.getElementById('board-name');
const range = document.getElementById('timing-range');
const timingRows = document.getElementById('timing-rows');
const holdMeter = document.getElementById('hold-meter');
const holdLabel = document.getElementById('hold-label');
const holdProgress = document.getElementById('hold-progress');
const touchHold = document.getElementById('touch-hold');
const nextLevel = document.getElementById('next-level');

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
  text: element.querySelector('.objective-text'),
}));
const echoTiming = document.getElementById('echo-timing');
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
let scheduleTraces = [];
let newRecord = false;
const progressCookie = 'past_shift_progress_v1';
const savedTimes = readTimes();

const levelButtons = LEVELS.map((level, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button level-button';
  button.dataset.levelSelect = String(index + 1);
  const number = document.createElement('span');
  number.className = 'level-number';
  number.textContent = String(index + 1).padStart(2, '0');
  const title = document.createElement('span');
  title.className = 'level-title';
  title.textContent = level.title;
  const record = document.createElement('span');
  record.className = 'level-record';
  button.append(number, title, record);
  button.addEventListener('click', () => selectLevel(index));
  levelSelect.append(button);
  return { button, record };
});

function readTimes() {
  try {
    const pair = document.cookie.split('; ').find(item => item.startsWith(progressCookie + '='));
    const source = pair ? JSON.parse(decodeURIComponent(pair.slice(progressCookie.length + 1))) : null;
    return Object.fromEntries(LEVELS.flatMap((level, index) => {
      const key = String(index + 1);
      const time = source?.[key];
      const maximum = Math.round(level.duration * 3 * 1000);
      return Number.isInteger(time) && time > 0 && time <= maximum ? [[key, time]] : [];
    }));
  } catch {
    return {};
  }
}

function updateLevels() {
  levelButtons.forEach(({ button, record }, index) => {
    const best = savedTimes[index + 1];
    if (index === game.levelIndex) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.toggleAttribute('data-cleared', Boolean(best));
    record.textContent = best ? `Best ${(best / 1000).toFixed(2)} s` : 'Not cleared';
  });
}

function saveTime() {
  const key = game.levelIndex + 1;
  const elapsed = Math.round(game.runTime * 1000);
  // A second tab may have recorded a faster result or cleared a different level.
  for (const [level, time] of Object.entries(readTimes())) {
    savedTimes[level] = Math.min(savedTimes[level] ?? Infinity, time);
  }
  newRecord = !savedTimes[key] || elapsed < savedTimes[key];
  if (newRecord) {
    savedTimes[key] = elapsed;
    try {
      const secure = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${progressCookie}=${encodeURIComponent(JSON.stringify(savedTimes))}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
    } catch {
      // The record remains visible for this visit when cookie access is blocked.
    }
  }
  updateLevels();
}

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

function padName(index) {
  return game.level.pads[index].label;
}

function updateReadout() {
  const { duration } = game.level;
  const remaining = Math.max(0, duration - game.elapsed);
  const nextClockText = (Math.ceil(remaining * 10) / 10).toFixed(1);
  if (nextClockText !== clockText) {
    clockText = nextClockText;
    time.textContent = clockText;
    boardTimer.textContent = clockText + ' s';
    timeFill.style.transform = `scaleX(${remaining / duration})`;
    consolePanel.dataset.urgent = String(remaining <= 3 && game.status !== 'won');
  }
  const step = game.level.recordings[game.stage]?.steps[game.routeStep];
  holdMeter.hidden = touchHold.hidden = !step?.hold || game.status !== 'playing';
  if (!holdMeter.hidden) {
    holdProgress.max = touchHold.max = step.hold;
    holdProgress.value = touchHold.value = game.holdProgress;
    const label = `Hold ${padName(step.pad)} · ${game.holdProgress.toFixed(1)} / ${step.hold.toFixed(1)} s`;
    if (holdLabel.textContent !== label) holdLabel.textContent = label;
  }
  if (!echoTiming.hidden) timingRows.style.setProperty('--playhead', `${game.elapsed / duration * 100}%`);
}

function intervalsOnPad(trace, pad, activeFrom) {
  const intervals = [];
  let start = null;
  const radiusSquared = pad.radius ** 2;
  for (let frame = activeFrom; frame < trace.length; frame++) {
    const point = trace[frame];
    const inside = (point.x - pad.x) ** 2 + (point.y - pad.y) ** 2 <= radiusSquared;
    if (inside && start === null) start = frame;
    if (!inside && start !== null) {
      intervals.push([start * STEP_SECONDS, frame * STEP_SECONDS]);
      start = null;
    }
  }
  if (start !== null) intervals.push([start * STEP_SECONDS, game.level.duration]);
  return intervals;
}

function updateEchoTiming() {
  if (scheduleTraces.length === game.traces.length &&
      scheduleTraces.every((trace, index) => trace === game.traces[index])) return;

  scheduleTraces = [...game.traces];
  echoTiming.hidden = scheduleTraces.length === 0;
  range.textContent = `0–${game.level.duration} s`;
  timingRows.replaceChildren();
  for (const [index, trace] of scheduleTraces.entries()) {
    for (const [step, { pad: padIndex }] of game.level.recordings[index].steps.entries()) {
      const name = padName(padIndex);
      const activeFrom = game.echoStepFrames[index][step];
      const intervals = intervalsOnPad(trace, game.level.pads[padIndex], activeFrom);
      const row = document.createElement('div');
      row.className = 'timing-row';
      row.dataset.echo = index === 0 ? 'A' : 'B';
      const label = document.createElement('span');
      label.textContent = name;
      label.setAttribute('aria-label', `Switch ${name}`);
      const track = document.createElement('div');
      track.className = 'timing-track';
      track.setAttribute('aria-hidden', 'true');
      for (const [start, end] of intervals) {
        const interval = document.createElement('i');
        interval.style.left = `${start / game.level.duration * 100}%`;
        interval.style.width = `${(end - start) / game.level.duration * 100}%`;
        track.append(interval);
      }
      const times = intervals.map(([start, end]) => `${start.toFixed(1)}–${end.toFixed(1)}`);
      const timeLabel = document.createElement('span');
      timeLabel.className = 'timing-label';
      timeLabel.textContent = times.at(-1) ?? '—';
      row.title = `Echo on Switch ${name}: ${times.join(', ')} s`;
      row.append(label, track, timeLabel);
      timingRows.append(row);
    }
  }
}

function getBriefing(stage) {
  if (game.levelIndex === 0) return briefings[stage];
  if (stage === 2) {
    return {
      title: 'Follow the echoes.',
      ready: 'Use each opening to get through the rooms in order. Check the echo schedule if you need to wait.',
      playing: 'Cross the gates while the echoes hold them open, then step onto the relay.',
      short: 'Follow the echoes to the relay.',
    };
  }
  const recording = game.level.recordings[stage];
  const route = recording.steps;
  const current = route[game.routeStep];
  const name = padName(current.pad);
  const routeText = route.map(step => padName(step.pad)).join(' → ');
  const hold = current.hold;
  const finalHold = `Stand on Switch ${name} and lock your echo there.`;
  const timedHold = `Stand on Switch ${name} for at least ${hold?.toFixed(1)} seconds, then move on.`;
  const start = route[0];
  const firstInstruction = start.hold
    ? `Hold ${padName(start.pad)} for at least ${start.hold.toFixed(1)} seconds before moving on.`
    : finalHold;
  const gates = recording.gates?.map(index => game.level.gates[index].label).join(' and ');
  const gateLabel = recording.gates?.length === 1 ? 'Gate' : 'Gates';
  const approach = gates ? `Follow Echo A through ${gateLabel} ${gates}. ` : '';
  return {
    title: `Record Echo ${stage === 0 ? 'A' : 'B'}.`,
    ready: `${approach}Route ${routeText}. ${firstInstruction}`,
    playing: hold ? timedHold : finalHold,
    short: hold ? `Hold ${name} for ${hold.toFixed(1)} s.` : `Reach and lock Switch ${name}.`,
  };
}

function updateInterface() {
  updateReadout();
  const status = stateName();
  const { stage, canCommit } = game;
  const key = [game.levelIndex, status, stage, game.routeStep, canCommit, game.openGates.join(), game.attempts, game.retries].join('|');
  if (key === interfaceKey) return;
  interfaceKey = key;

  const playing = status === 'playing';
  const won = status === 'won';
  const ready = status === 'ready';
  const shift = stage + 1;
  const briefing = getBriefing(stage);
  view.dataset.state = status;
  view.dataset.level = String(game.levelIndex + 1);
  view.dataset.routeStep = String(game.routeStep);
  view.dataset.gates = game.openGates.map(Number).join('');
  boardName.textContent = game.level.title;
  view.dataset.stage = String(shift);
  shiftNumber.textContent = String(shift).padStart(2, '0');
  network.dataset.status = won ? 'online' : 'offline';
  networkLabel.textContent = won ? 'Power restored' : 'Blackout';

  for (const [index, objective] of objectives.entries()) {
    const locked = index < stage;
    const active = index === stage && !won;
    const route = game.level.recordings[index]?.steps;
    const powered = won || (playing && Boolean(route?.some(step => game.activePads[step.pad])));
    objective.text.textContent = route
      ? (route.length === 1 ? `Hold Switch ${padName(route[0].pad)}` : route.map(step => padName(step.pad)).join(' → '))
      : 'Reach the relay';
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
      action = stage === 2 ? 'Reach the relay' : `Find Switch ${padName(game.targetPad)}`;
    }
  } else if (status === 'paused') {
    title = 'Shift paused.';
    description = 'Resume to pick up where you left off.';
    short = 'Shift paused.';
    action = 'Resume shift';
    banner = 'Paused';
  } else if (status === 'timeout') {
    title = 'Time ran out.';
    description = stage === 0 ? 'Retry and complete the switch route before time runs out.' :
      'Retry this shift, or redo the previous one to change when its echo opens the gates.';
    short = 'Time ran out.';
    action = 'Retry shift';
    banner = 'Time’s up';
  } else if (won) {
    title = 'The city is back online.';
    const total = game.runTime.toFixed(2);
    description = newRecord ? `New best time: ${total} s.` : `Completed in ${total} s.`;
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
  nextLevel.hidden = !won || game.levelIndex + 1 >= LEVELS.length;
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
  newRecord = false;
  game.reset();
  syncAction();
}

function selectLevel(index) {
  if (index === game.levelIndex) return;
  game.selectLevel(index);
  paused = false;
  newRecord = false;
  clockText = '';
  updateLevels();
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
nextLevel.addEventListener('click', () => selectLevel(game.levelIndex + 1));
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
      if (game.status === 'won') {
        saveTime();
        playSound('won');
      } else if (game.status === 'timeout') playSound('timeout');
      else if (game.stage !== previousStage) playSound('lock');
    } else if (game.openGates.some((open, index) => open && !previousGates[index])) {
      playSound('gate');
    }
    updateInterface();
  }
  renderer.draw(game, now);
  requestAnimationFrame(tick);
}

updateLevels();
updateInterface();
requestAnimationFrame(tick);
