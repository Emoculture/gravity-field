import test from 'node:test';
import assert from 'node:assert/strict';
import { FieldPair, Spring, WaveField } from './physics.js';

test('closed-form spring matches elapsed time across 30 Hz and 120 Hz', () => {
  for (const viscosity of [0, 0.6521739130434783, 1]) {
    const slow = new Spring(10);
    const fast = new Spring(10);
    slow.target = fast.target = 90;
    for (let i = 0; i < 12; i++) slow.step(1 / 30, 0.65, viscosity);
    for (let i = 0; i < 48; i++) fast.step(1 / 120, 0.65, viscosity);
    assert.ok(Math.abs(slow.value - fast.value) < 1e-8);
    assert.ok(Math.abs(slow.velocity - fast.velocity) < 1e-8);
  }
});

test('spring overshoots when loose, does not overshoot when heavily damped, and settles', () => {
  const elastic = new Spring();
  const damp = new Spring();
  elastic.target = damp.target = 100;
  let max = 0;
  for (let i = 0; i < 300; i++) {
    max = Math.max(max, elastic.step(1 / 120, 1, 0));
    assert.ok(damp.step(1 / 120, 1, 1) <= 100);
  }
  assert.ok(max > 120);
  assert.equal(elastic.value, 100);
  assert.equal(damp.value, 100);
  assert.equal(elastic.snap(4), 4);
  assert.deepEqual([elastic.value, elastic.target, elastic.velocity], [4, 4, 0]);
});

test('field has bounded attraction, direct drag, and continuous merge and separation', () => {
  const pair = new FieldPair();
  const cfg = { a: [0, 0], b: [250, 0], radius: 65, attraction: 1 };
  const far = pair.step(1 / 60, cfg);
  assert.equal(far.bond, 0);
  let near;
  for (let i = 0; i < 120; i++) {
    near = pair.step(1 / 60, { ...cfg, b: [103, 0], dragging: 1 });
    assert.deepEqual(near.b, [103, 0]);
  }
  assert.ok(near.a[0] > far.a[0]);
  assert.ok(near.b[0] - near.a[0] > 70);
  assert.ok(near.bond > 0.6 && near.bond <= 1);
  const started = pair.step(1 / 60, cfg);
  assert.ok(started.bond > 0 && started.bond <= 1);
  let settled;
  for (let i = 0; i < 240; i++) settled = pair.step(1 / 60, cfg);
  assert.equal(settled.bond, 0);
});

test('coincident anchors and malformed optional inputs cannot destabilize the field', () => {
  const pair = new FieldPair();
  for (const dt of [0, 0.016, 10, -1, NaN]) {
    const out = pair.step(dt, { a: [1, 2], b: [1, 2], pointer: [NaN, Infinity], radius: -1 });
    assert.deepEqual(out.a, [1, 2]);
    assert.deepEqual(out.b, [1, 2]);
    assert.ok(out.bond >= 0 && out.bond <= 1);
  }
});

test('wave buffer stores bounded and expiring ripple emitters', () => {
  const waves = new WaveField({ maxWaves: 2, lifetime: 1 });
  waves.emit(0, 0, 0);
  waves.emit(20, 10, 0.2, 0.42);
  waves.emit(30, 20, 0.4, 9);
  assert.deepEqual(waves.active(0.5).map(({ strength }) => strength), [0.42, 1]);
  assert.equal(waves.active(1.3).length, 1);
  assert.equal(waves.active(1.5).length, 0);
});
