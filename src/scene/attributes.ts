/**
 * Deterministic PRNG and per-instance attribute generators for the
 * 3-layer GPU InstancedMesh sculpture.
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface InstanceAttributeBuffers {
  initialPos: Float32Array;
  randomRot: Float32Array;
  randomSeed: Float32Array;
  count: number;
}

/**
 * Generates uniform random unit quaternion on SO(3) (Shoemake's method).
 */
function writeRandomQuaternion(
  out: Float32Array,
  offset: number,
  rand: () => number
): void {
  const u1 = rand();
  const u2 = rand() * Math.PI * 2;
  const u3 = rand() * Math.PI * 2;
  const sqrtOneMinusU1 = Math.sqrt(1 - u1);
  const sqrtU1 = Math.sqrt(u1);

  out[offset] = sqrtOneMinusU1 * Math.sin(u2);
  out[offset + 1] = sqrtOneMinusU1 * Math.cos(u2);
  out[offset + 2] = sqrtU1 * Math.sin(u3);
  out[offset + 3] = sqrtU1 * Math.cos(u3);
}

/**
 * Generates per-instance buffers for the primary 2.0 x 1.0 floating slab.
 * Uses a jittered stratified grid so there are zero visible moire/grid artifacts
 * while keeping uniform volumetric density across the entire silhouette.
 */
export function generateSlabAttributes(
  count: number,
  seed = 1337
): InstanceAttributeBuffers {
  const rand = mulberry32(seed);
  const initialPos = new Float32Array(count * 3);
  const randomRot = new Float32Array(count * 4);
  const randomSeed = new Float32Array(count);

  const aspect = 2.0; // 2.0 x 1.0 slab
  const cols = Math.max(1, Math.round(Math.sqrt(count * aspect)));
  const rows = Math.max(1, Math.ceil(count / cols));
  const cellW = 2.0 / cols;
  const cellH = 1.0 / rows;

  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);

    // Base jittered coordinate in X:[-1, 1], Y:[-0.5, 0.5], Z: ~0
    const jx = (rand() - 0.5) * cellW * 1.65;
    const jy = (rand() - 0.5) * cellH * 1.65;
    let x = -1.0 + (col + 0.5) * cellW + jx;
    let y = -0.5 + (row + 0.5) * cellH + jy;

    // Slight soft organic feathering along outer edges so the slab feels porous
    if (rand() < 0.14) {
      x += (rand() - 0.5) * 0.14;
      y += (rand() - 0.5) * 0.1;
    }

    // Clamp softly to keep crisp 2x1 aspect silhouette
    x = Math.max(-1.06, Math.min(1.06, x));
    y = Math.max(-0.54, Math.min(0.54, y));

    // Subtle intrinsic thickness jitter so flat edges have porous mineral volume
    const z = (rand() - 0.5) * 0.045;

    const p3 = i * 3;
    initialPos[p3] = x;
    initialPos[p3 + 1] = y;
    initialPos[p3 + 2] = z;

    writeRandomQuaternion(randomRot, i * 4, rand);
    randomSeed[i] = rand();
  }

  return { initialPos, randomRot, randomSeed, count };
}

/**
 * Generates per-instance buffers for the sparse floating debris shard layer.
 */
export function generateDebrisAttributes(
  count: number,
  seed = 7331
): InstanceAttributeBuffers {
  const rand = mulberry32(seed);
  const initialPos = new Float32Array(count * 3);
  const randomRot = new Float32Array(count * 4);
  const randomSeed = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // Concentrated near the slab but drifting wider in halo pockets
    const isHalo = rand() < 0.35;
    const spreadX = isHalo ? 2.55 : 2.15;
    const spreadY = isHalo ? 1.4 : 1.08;
    const spreadZ = isHalo ? 0.65 : 0.28;

    const p3 = i * 3;
    initialPos[p3] = (rand() - 0.5) * spreadX;
    initialPos[p3 + 1] = (rand() - 0.5) * spreadY;
    initialPos[p3 + 2] = (rand() - 0.5) * spreadZ + (isHalo ? 0.08 : 0.02);

    writeRandomQuaternion(randomRot, i * 4, rand);
    randomSeed[i] = rand();
  }

  return { initialPos, randomRot, randomSeed, count };
}
