import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from '../engine.mjs';

test('a plate signals occupancy before a recording can be locked', () => {
  const game = new Game(2);
  game.start();
  const [upper, lower] = game.level.pads;
  const stepOn = plate => {
    game.player = { x: plate.x, y: plate.y };
    game.step();
  };

  stepOn(lower);
  assert.equal(game.openGates[2], true);
  assert.equal(game.commit(), false);

  stepOn(upper);
  assert.equal(game.openGates[2], false);
  assert.equal(game.openGates[0], true);

  for (let frame = 0; frame < 110; frame++) game.step();
  stepOn(lower);
  assert.equal(game.openGates[2], true);
  assert.equal(game.commit(), true);

  game.start();
  game.step();
  assert.equal(game.openGates[2], true, 'the echo replays the early plate press');
  game.step();
  assert.equal(game.openGates[2], false, 'the echo also replays leaving the plate');
  assert.equal(game.openGates[0], true);
});
