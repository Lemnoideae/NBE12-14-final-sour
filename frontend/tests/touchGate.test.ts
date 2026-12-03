import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTouchGate } from '../src/utils/touchGate.ts';

test('three contacts, fourth ignored; release and cancel free slots', () => {
  const gate = createTouchGate();
  assert.deepEqual([1, 2, 3, 4].map((id) => gate.down(id, 100)), [true, true, true, false]);
  assert.equal(gate.down(1, 100), false);
  gate.release(1);
  assert.equal(gate.down(5, 101), true);
  gate.release(2); // pointercancel uses the same release operation
  assert.equal(gate.down(6, 102), true);
  gate.clear();
  assert.equal(gate.down(7, 103), true);
});

test('touch clicks are suppressed; explicit mouse and pen remain usable', () => {
  const gate = createTouchGate();
  gate.down(1, 1000);
  assert.equal(gate.shouldClick('touch', 3000), false);
  assert.equal(gate.shouldClick(undefined, 1699), false);
  assert.equal(gate.shouldClick(undefined, 1700), true);
  assert.equal(gate.shouldClick('mouse', 1001), true);
  assert.equal(gate.shouldClick('pen', 1001), true);
});
