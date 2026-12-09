import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from '../engine.mjs';

test('an echo reproduces plate presses even when the route is taken out of order', () => {
  const game = new Game(2);
  game.start();
  const [, lower] = game.level.pads;

  game.player = { x: lower.x, y: lower.y };
  game.step();
  assert.equal(game.openGates[2], true);

  const firstFrameOnPlate = game.frame;
  game.player = { ...game.level.spawn };
  game.step();
  assert.equal(game.openGates[2], false);
  assert.equal(game.commit(), true, 'locking does not require the upper plate or a particular end point');

  game.start();
  for (let frame = 0; frame < firstFrameOnPlate; frame++) game.step();
  assert.equal(game.openGates[2], true);
  game.step();
  assert.equal(game.openGates[2], false);
});

test('both recordings can lock immediately at the spawn', () => {
  const game = new Game(2);

  for (let shift = 0; shift < 2; shift++) {
    assert.equal(game.commit(), false, 'start the shift before locking');
    assert.equal(game.start(), true);
    assert.equal(game.commit(), true);
    assert.equal(game.stage, shift + 1);
    assert.deepEqual(game.traces[shift].at(-1), game.level.spawn);
  }

  assert.equal(game.start(), true);
  assert.equal(game.commit(), false, 'the final shift must reach the relay');
});

test('time running out still locks automatically on the end plate', () => {
  const game = new Game(2);
  game.start();
  const end = game.level.pads[game.level.autoLockPads[0]];
  game.player = { x: end.x, y: end.y };
  for (let frame = 0; frame < game.shiftFrames; frame++) game.step();
  assert.equal(game.status, 'ready');
  assert.equal(game.stage, 1);

  game.start();
  for (let frame = 0; frame < game.shiftFrames; frame++) game.step();
  assert.equal(game.status, 'timeout');
});
