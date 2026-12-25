import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DENSITY_TIERS,
  computeAutoPulseState,
  computeLightPosition,
  dampValue,
  mapNormalizedToSlab,
  mapSlabToNormalized,
} from './config';
import { generateDebrisAttributes, generateSlabAttributes } from './attributes';

test('density tiers match requested point budgets', () => {
  assert.equal(DENSITY_TIERS.low.slabCount + DENSITY_TIERS.low.debrisCount, 15000);
  assert.equal(DENSITY_TIERS.medium.slabCount + DENSITY_TIERS.medium.debrisCount, 35000);
  assert.equal(DENSITY_TIERS.high.slabCount + DENSITY_TIERS.high.debrisCount, 60000);
});

test('slab <-> normalized coordinate mapping round-trips accurately', () => {
  const samples: Array<[number, number]> = [
    [0, 0],
    [0.5, 0.5],
    [1, 1],
    [0.25, 0.75],
  ];
  for (const [nx, ny] of samples) {
    const slab = mapNormalizedToSlab(nx, ny);
    const back = mapSlabToNormalized(slab.tx, slab.ty);
    assert.ok(Math.abs(back.nx - nx) < 1e-6);
    assert.ok(Math.abs(back.ny - ny) < 1e-6);
  }
});

test('dampValue converges monotonically toward target', () => {
  let value = 0;
  for (let i = 0; i < 60; i++) {
    const next = dampValue(value, 1, 0.12, 1 / 60);
    assert.ok(next > value);
    assert.ok(next <= 1);
    value = next;
  }
  assert.ok(value > 0.99);
});

test('computeAutoPulseState stays inside slab bounds and starts dramatic', () => {
  const start = computeAutoPulseState(0);
  assert.ok(start.tx < -0.2);
  assert.ok(start.rad > 0.8);

  for (let t = 0; t < 60; t += 0.5) {
    const s = computeAutoPulseState(t);
    assert.ok(s.tx >= -1 && s.tx <= 1);
    assert.ok(s.ty >= -0.5 && s.ty <= 0.5);
    assert.ok(s.rad >= 0 && s.rad <= 1);
  }
});

test('computeLightPosition preserves requested radius', () => {
  const dist = 4.2;
  const [x, y, z] = computeLightPosition(42, 35, dist);
  const actual = Math.hypot(x, y, z);
  assert.ok(Math.abs(actual - dist) < 1e-6);
});

test('attribute generators produce deterministic bounded buffers and unit quaternions', () => {
  const a = generateSlabAttributes(500, 123);
  const b = generateSlabAttributes(500, 123);
  assert.deepEqual(a.initialPos, b.initialPos);
  assert.equal(a.initialPos.length, 500 * 3);
  assert.equal(a.randomRot.length, 500 * 4);
  assert.equal(a.randomSeed.length, 500);

  for (let i = 0; i < 500; i++) {
    const x = a.initialPos[i * 3];
    const y = a.initialPos[i * 3 + 1];
    assert.ok(x >= -1.1 && x <= 1.1);
    assert.ok(y >= -0.6 && y <= 0.6);

    const qx = a.randomRot[i * 4];
    const qy = a.randomRot[i * 4 + 1];
    const qz = a.randomRot[i * 4 + 2];
    const qw = a.randomRot[i * 4 + 3];
    const qLen = Math.hypot(qx, qy, qz, qw);
    assert.ok(Math.abs(qLen - 1) < 1e-5);

    const s = a.randomSeed[i];
    assert.ok(s >= 0 && s < 1);
  }

  const debris = generateDebrisAttributes(200, 456);
  assert.equal(debris.count, 200);
  assert.equal(debris.randomRot.length, 800);
});
