import { Game, LEVELS, STEP_SECONDS } from './engine.mjs?v=4';
import { createRenderer } from './renderer.mjs?v=3';

const game = new Game();
const view = document.getElementById('viewport');
const renderer = createRenderer(document.getElementById('city'), game.level);
const consolePanel = document.querySelector('.console');
const levelSelect = document.getElementById('level-select');
const boardName = document.getElementById('board-name');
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

let paused = false;
let lastFrame;
let accumulator = 0;
let interfaceKey = '';
let soundOn = false;
let audioContext;
let clockText = '';
let recordingIncomplete = false;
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
    if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
    // Save keys are permanent per level. Keep records for levels outside this build too.
    return Object.fromEntries(Object.entries(source).filter(([key, time]) =>
      /^[1-9]\d*$/.test(key) && Number.isSafeInteger(time) && time > 0));
  } catch {
    return {};
  }
}

function updateLevels() {
  levelButtons.forEach(({ button, record }, index) => {
    const best = savedTimes[LEVELS[index].recordKey];
    if (index === game.levelIndex) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.toggleAttribute('data-cleared', Boolean(best));
    record.textContent = best ? `Best ${(best / 1000).toFixed(2)} s` : 'Not cleared';
  });
}

function saveTime() {
  const key = game.level.recordKey;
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
}

function updateInterface() {
  updateReadout();
  const status = stateName();
  const { stage } = game;
  const key = [game.levelIndex, status, stage, recordingIncomplete].join('|');
  if (key === interfaceKey) return;
  interfaceKey = key;

  const playing = status === 'playing';
  const won = status === 'won';
  const ready = status === 'ready';
  const shift = stage + 1;
  view.dataset.state = status;
  view.dataset.level = String(game.levelIndex + 1);
  boardName.textContent = game.level.title;
  view.dataset.stage = String(shift);
  shiftNumber.textContent = String(shift).padStart(2, '0');
  network.dataset.status = won ? 'online' : 'offline';
  networkLabel.textContent = won ? 'Power restored' : 'Blackout';

  for (const [index, objective] of objectives.entries()) {
    const locked = index < stage;
    const active = index === stage && !won;
    objective.element.toggleAttribute('data-locked', locked);
    if (active) objective.element.setAttribute('aria-current', 'step');
    else objective.element.removeAttribute('aria-current');
    objective.state.textContent = won ? 'Done' : locked ? 'Recorded' : active ? 'Current' : 'Waiting';
  }

  const recording = stage < game.level.recordings.length;
  let title = recording ? `Record Echo ${shift}.` : 'Bring the city back.';
  let description = recording
    ? 'Your next shift will replay this recording.'
    : 'Reach the main relay with both echoes in play.';
  let short = recording ? `Record Echo ${shift}.` : 'Restore power.';
  let action = `Start shift ${shift}`;
  let banner = '';

  if (playing) {
    action = recording ? 'Lock echo' : 'Restore power';
    if (recordingIncomplete) {
      title = 'Recording incomplete.';
      description = 'You can keep moving or retry this shift.';
      short = 'Recording incomplete.';
    }
  } else if (status === 'paused') {
    title = 'Shift paused.';
    description = 'Resume to pick up where you left off.';
    short = 'Shift paused.';
    action = 'Resume shift';
    banner = 'Paused';
  } else if (status === 'timeout') {
    title = 'Time ran out.';
    description = stage === 0 ? 'Try another approach.' :
      'Try this shift again or change an earlier recording.';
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
  primary.disabled = touchPrimary.disabled = playing && !recording;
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
      recordingIncomplete = false;
      game.start();
      syncAction('start');
      break;
    case 'playing':
      if (game.commit()) {
        recordingIncomplete = false;
        syncAction('lock');
      } else if (game.stage < game.level.recordings.length) {
        recordingIncomplete = true;
        updateInterface();
      }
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
  recordingIncomplete = false;
  game.retry(stage);
  syncAction();
}

function reset() {
  paused = false;
  newRecord = false;
  recordingIncomplete = false;
  game.reset();
  syncAction();
}

function selectLevel(index) {
  if (index === game.levelIndex) return;
  game.selectLevel(index);
  paused = false;
  newRecord = false;
  recordingIncomplete = false;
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
  const gates = game.openGates.map(Number).join('');
  if (view.dataset.gates !== gates) view.dataset.gates = gates;
  renderer.draw(game, now);
  requestAnimationFrame(tick);
}

updateLevels();
updateInterface();
requestAnimationFrame(tick);
