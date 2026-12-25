import * as THREE from 'three';
import type { PaletteDef } from './config';

export type SculptureLayerId = 'base' | 'erupted' | 'debris';

export interface SculptureUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uTouchX: THREE.IUniform<number>;
  uTouchY: THREE.IUniform<number>;
  uTouchRadius: THREE.IUniform<number>;
  uFieldRadius: THREE.IUniform<number>;
  uDisplacementStrength: THREE.IUniform<number>;
  uTerrainAmplitude: THREE.IUniform<number>;
  uEruptionTurbulence: THREE.IUniform<number>;
  uMoveThreshold: THREE.IUniform<number>;
  uShardScale: THREE.IUniform<number>;
  uBaseDark: THREE.IUniform<THREE.Color>;
  uBaseMid: THREE.IUniform<THREE.Color>;
  uBaseHighlight: THREE.IUniform<THREE.Color>;
  uRamp0: THREE.IUniform<THREE.Color>;
  uRamp1: THREE.IUniform<THREE.Color>;
  uRamp2: THREE.IUniform<THREE.Color>;
  uRamp3: THREE.IUniform<THREE.Color>;
  uRamp4: THREE.IUniform<THREE.Color>;
  uRamp5: THREE.IUniform<THREE.Color>;
  uRamp6: THREE.IUniform<THREE.Color>;
  uDebrisAccent: THREE.IUniform<THREE.Color>;
}

export function createSculptureUniforms(palette: PaletteDef): SculptureUniforms {
  return {
    uTime: { value: 0 },
    uTouchX: { value: -0.34 },
    uTouchY: { value: 0.02 },
    uTouchRadius: { value: 0.74 },
    uFieldRadius: { value: 0.48 },
    uDisplacementStrength: { value: 1.08 },
    uTerrainAmplitude: { value: 0.25 },
    uEruptionTurbulence: { value: 0.72 },
    uMoveThreshold: { value: 0.16 },
    uShardScale: { value: 1.0 },
    uBaseDark: { value: new THREE.Color(palette.baseDark) },
    uBaseMid: { value: new THREE.Color(palette.baseMid) },
    uBaseHighlight: { value: new THREE.Color(palette.baseHighlight) },
    uRamp0: { value: new THREE.Color(palette.ramp[0]) },
    uRamp1: { value: new THREE.Color(palette.ramp[1]) },
    uRamp2: { value: new THREE.Color(palette.ramp[2]) },
    uRamp3: { value: new THREE.Color(palette.ramp[3]) },
    uRamp4: { value: new THREE.Color(palette.ramp[4]) },
    uRamp5: { value: new THREE.Color(palette.ramp[5]) },
    uRamp6: { value: new THREE.Color(palette.ramp[6]) },
    uDebrisAccent: { value: new THREE.Color(palette.debrisAccent) },
  };
}

export function applyPaletteToUniforms(
  uniforms: SculptureUniforms,
  palette: PaletteDef
): void {
  uniforms.uBaseDark.value.set(palette.baseDark);
  uniforms.uBaseMid.value.set(palette.baseMid);
  uniforms.uBaseHighlight.value.set(palette.baseHighlight);
  uniforms.uRamp0.value.set(palette.ramp[0]);
  uniforms.uRamp1.value.set(palette.ramp[1]);
  uniforms.uRamp2.value.set(palette.ramp[2]);
  uniforms.uRamp3.value.set(palette.ramp[3]);
  uniforms.uRamp4.value.set(palette.ramp[4]);
  uniforms.uRamp5.value.set(palette.ramp[5]);
  uniforms.uRamp6.value.set(palette.ramp[6]);
  uniforms.uDebrisAccent.value.set(palette.debrisAccent);
}

/**
 * Shared GLSL noise + quaternion + deformation library.
 * Uses Ashima 3D Simplex Noise with curl-like domain-warped ridge folding
 * so shards cluster into crisp, sinuous volcanic/coral ribbons and deep crevices.
 */
const GLSL_NOISE_AND_DEFORM = /* glsl */ `
attribute vec3 aInitialPos;
attribute vec4 aRandomRot;
attribute float aRandomSeed;

uniform float uTime;
uniform float uTouchX;
uniform float uTouchY;
uniform float uTouchRadius;
uniform float uFieldRadius;
uniform float uDisplacementStrength;
uniform float uTerrainAmplitude;
uniform float uEruptionTurbulence;
uniform float uMoveThreshold;
uniform float uShardScale;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 snoiseVec3(vec3 p) {
  return vec3(
    snoise(p),
    snoise(p + vec3(31.416, 15.137, 47.853)),
    snoise(p + vec3(19.731, 63.112, 23.417))
  );
}

vec3 rotateByQuat(vec3 v, vec4 q) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

vec4 quatFromAxisAngle(vec3 axis, float angle) {
  float halfA = angle * 0.5;
  return vec4(normalize(axis) * sin(halfA), cos(halfA));
}

vec4 quatMul(vec4 a, vec4 b) {
  return vec4(
    a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz),
    a.w * b.w - dot(a.xyz, b.xyz)
  );
}

struct DeformResult {
  vec3 pos;
  float move;
  float weight;
  float ridge;
  float fineNoise;
  float localNoise;
  float instanceScale;
};

DeformResult evaluateSculptureDeform(int layerKind) {
  DeformResult res;
  vec3 p0 = aInitialPos;

  // Step A: Base Mineral Terrain Noise (crisp folded volcanic ridges + porous grit)
  float slowT = uTime * 0.028;
  vec3 warpBase = snoiseVec3(p0 * 1.35 + vec3(slowT, -slowT * 0.55, slowT * 0.35));
  vec3 wp = p0 + warpBase * 0.22;

  // Sweeping sinuous volcanic ridges (sheet folds with deep black valleys)
  float waveN = snoise(vec3(wp.xy * 1.48, slowT * 1.1));
  float ridgeWave = 1.0 - abs(waveN);
  float ridgeSharp = pow(ridgeWave, 2.8) - 0.28;

  // Secondary cross-ridge for gnarled mineral relief
  float f1 = snoise(wp * 3.6 + vec3(slowT * 0.6));
  float f2 = snoise(wp * 8.4 - vec3(slowT * 0.9, slowT * 0.4, 0.0));
  float crag = pow(abs(f1), 2.1) * sign(f1) * 0.55 + (1.0 - abs(f2)) * 0.45;

  float baseHeight = (ridgeSharp * 0.85 + crag * 0.28) * uTerrainAmplitude;
  vec3 pos = p0 + vec3(
    warpBase.x * uTerrainAmplitude * 0.28,
    warpBase.y * uTerrainAmplitude * 0.32 + ridgeSharp * 0.09 * uTerrainAmplitude,
    baseHeight
  );

  // Taper edges organically into a dramatic floating mineral island
  float edgeX = smoothstep(1.08, 0.72, abs(p0.x));
  float edgeY = smoothstep(0.56, 0.30, abs(p0.y));
  float edgeMask = edgeX * edgeY;
  pos.z *= mix(0.28, 1.0, edgeMask);

  // Step B: Interactive Volumetric Spherical Field Mask with torn noise edge
  float fieldEdgeNoise = snoise(vec3(p0.xy * 2.8, uTime * 0.08)) * 0.14;
  float distToCursor = length(pos.xy - vec2(uTouchX, uTouchY)) + fieldEdgeNoise;

  float radiusOffset = mix(-0.18, 0.24, clamp(uTouchRadius, 0.0, 1.0));
  float effectiveRadius = max(0.08, uFieldRadius + radiusOffset);
  float weight = 1.0 - smoothstep(effectiveRadius * 0.22, effectiveRadius * 1.18, distToCursor);
  float coreWeight = weight * weight;

  // Step C: Coherent Domain-Warped Ribbon Folding (coral petals / smoke sheets)
  // Low-frequency coherent warp twists sheets WITHOUT scattering into noisy confetti
  float fastT = uTime * 0.085;
  vec3 ep = p0 * 1.38 + vec3(fastT * 0.28, -fastT * 0.2, fastT * 0.36);
  vec3 warp1 = snoiseVec3(ep);
  vec3 warp2 = snoiseVec3(ep * 1.32 + warp1 * 1.05 + vec3(-fastT * 0.22, fastT * 0.18, fastT * 0.12));

  // Sharp continuous folded ribbon crest factor
  float sheetFold = 1.0 - abs(snoise(ep * 1.25 + warp1 * 1.18));
  float sheetSharp = pow(sheetFold, 2.25);

  // Pinch points gently along the folded ribbon surface for velvety draped continuity
  float petalArch = sin(p0.x * 2.4 + warp1.x * 2.2 + fastT * 0.8);
  vec3 eruptionVec = vec3(
    (warp1.x * 0.24 + warp2.x * 0.16) * uEruptionTurbulence,
    (warp1.y * 0.26 + petalArch * 0.16 + (sheetSharp - 0.35) * 0.22) * uEruptionTurbulence,
    (0.08 + sheetSharp * 0.44 + warp2.z * 0.18 + petalArch * 0.10) * uEruptionTurbulence
  );

  // Sweep outer left/right wings upward slightly like curled dry petals
  eruptionVec.z += coreWeight * 0.12 * uEruptionTurbulence;
  pos += eruptionVec * weight * uDisplacementStrength;

  // Step D: Displacement Magnitude (move)
  float move = length(pos - p0);

  // Layer-specific scale & sculpting
  float scale = 0.0;
  float seedSize = mix(0.68, 1.48, aRandomSeed);

  if (layerKind == 0) {
    // Layer 1: Base Charcoal Terrain (cratered smoothly where move >= uMoveThreshold)
    float keepMask = 1.0 - smoothstep(
      uMoveThreshold - 0.038,
      uMoveThreshold + 0.042,
      move + (aRandomSeed - 0.5) * 0.028
    );
    // Keep thin dark basalt ridges piercing inside the eruption for stark contrast
    float darkSpire = step(0.84, aRandomSeed) * step(0.62, sheetSharp) * 0.65;
    float finalMask = max(keepMask, darkSpire * (1.0 - smoothstep(uMoveThreshold + 0.22, uMoveThreshold + 0.36, move)));
    // Porous volcanic holes so dark crevices read velvety black
    float porousKeep = smoothstep(-0.48, 0.22, f1 + ridgeWave * 0.72 + aRandomSeed * 0.25);
    scale = uShardScale * seedSize * finalMask * mix(0.45, 1.18, porousKeep);
    if (scale < 0.08) scale = 0.0;
  } else if (layerKind == 1) {
    // Layer 2: Erupted Colored Organic Mass (inverse of Layer 1)
    float revealMask = smoothstep(
      uMoveThreshold - 0.048,
      uMoveThreshold + 0.048,
      move + (aRandomSeed - 0.5) * 0.032
    );
    // Coherent delicate curl along the ribbon edge (no wild scatter)
    vec3 ribbonCurl = vec3(warp2.x * 0.03, warp2.y * 0.04, (sheetSharp - 0.2) * 0.08) * revealMask * uEruptionTurbulence;
    pos += ribbonCurl;
    // Cluster density tightly on folded crests so ribbons feel silky & solid
    float cluster = mix(0.42, 1.24, smoothstep(0.10, 0.85, sheetSharp + aRandomSeed * 0.22));
    scale = uShardScale * seedSize * revealMask * cluster;
    if (scale < 0.08) scale = 0.0;
  } else {
    // Layer 3: Sparse Delicate Floating Debris Specks
    float debrisT = uTime * 0.055;
    vec3 drift = snoiseVec3(p0 * 1.1 + vec3(debrisT, -debrisT * 0.65, debrisT * 0.4));
    vec3 fineDrift = snoiseVec3(p0 * 2.5 - vec3(debrisT * 1.1));
    float dCursor = length(p0.xy - vec2(uTouchX, uTouchY));
    float dWeight = 1.0 - smoothstep(0.0, max(0.32, effectiveRadius * 1.45), dCursor);

    pos = p0 + drift * 0.30 + fineDrift * 0.09;
    pos.z += (0.09 + 0.22 * dWeight) * uDisplacementStrength;
    pos.y += dWeight * 0.08 * sin(aRandomSeed * 6.2831 + uTime * 0.22);

    move = length(pos - p0);
    weight = dWeight;
    // Keep only delicate sparse dust flecks visible (thin further by seed)
    float keepDust = smoothstep(0.28, 0.85, aRandomSeed + dWeight * 0.42);
    float twinkle = 0.68 + 0.42 * sin(uTime * 0.75 + aRandomSeed * 25.0);
    scale = uShardScale * mix(0.42, 1.12, aRandomSeed) * twinkle * keepDust;
    if (scale < 0.12) scale = 0.0;
  }

  res.pos = pos;
  res.move = move;
  res.weight = weight;
  res.ridge = ridgeSharp;
  res.fineNoise = f1;
  res.localNoise = sheetSharp;
  res.instanceScale = scale;
  return res;
}
`;

/**
 * Helper to inject palette circular color ramp in fragment shader.
 */
const GLSL_COLOR_RAMP = /* glsl */ `
uniform vec3 uBaseDark;
uniform vec3 uBaseMid;
uniform vec3 uBaseHighlight;
uniform vec3 uRamp0;
uniform vec3 uRamp1;
uniform vec3 uRamp2;
uniform vec3 uRamp3;
uniform vec3 uRamp4;
uniform vec3 uRamp5;
uniform vec3 uRamp6;
uniform vec3 uDebrisAccent;

vec3 sampleCircularRamp(float t) {
  float f = fract(t) * 6.0;
  if (f < 1.0) return mix(uRamp0, uRamp1, f);
  if (f < 2.0) return mix(uRamp1, uRamp2, f - 1.0);
  if (f < 3.0) return mix(uRamp2, uRamp3, f - 2.0);
  if (f < 4.0) return mix(uRamp3, uRamp4, f - 3.0);
  if (f < 5.0) return mix(uRamp4, uRamp5, f - 4.0);
  return mix(uRamp5, uRamp6, f - 5.0);
}
`;

function injectVertexDeform(
  shader: THREE.WebGLProgramParametersWithUniforms,
  layerKind: number,
  uniforms: SculptureUniforms,
  includeColorVaryings: boolean
): void {
  Object.assign(shader.uniforms, uniforms);

  const varyingDecls = includeColorVaryings
    ? /* glsl */ `
      varying float vMove;
      varying float vWeight;
      varying float vRidge;
      varying float vLocalNoise;
      varying float vSeed;
      varying float vFineNoise;
    `
    : '';

  shader.vertexShader = shader.vertexShader.replace(
    '#include <common>',
    /* glsl */ `
    #include <common>
    ${GLSL_NOISE_AND_DEFORM}
    ${varyingDecls}
    `
  );

  if (includeColorVaryings) {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      /* glsl */ `
      #include <beginnormal_vertex>
      vec4 instQuatN = normalize(aRandomRot);
      float spinN = uTime * (0.03 + aRandomSeed * 0.06) * (${layerKind === 2 ? '2.0' : '0.35'});
      instQuatN = quatMul(quatFromAxisAngle(vec3(0.4, 1.0, 0.25), spinN), instQuatN);
      objectNormal = normalize(rotateByQuat(objectNormal, instQuatN));
      `
    );
  }

  const varyingAssign = includeColorVaryings
    ? /* glsl */ `
      vMove = def.move;
      vWeight = def.weight;
      vRidge = def.ridge;
      vLocalNoise = def.localNoise;
      vSeed = aRandomSeed;
      vFineNoise = def.fineNoise;
    `
    : '';

  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    /* glsl */ `
    #include <begin_vertex>
    DeformResult def = evaluateSculptureDeform(${layerKind});
    vec4 instQuatV = normalize(aRandomRot);
    float spinV = uTime * (0.03 + aRandomSeed * 0.06) * (${layerKind === 2 ? '2.0' : '0.35'});
    instQuatV = quatMul(quatFromAxisAngle(vec3(0.4, 1.0, 0.25), spinV), instQuatV);
    transformed = rotateByQuat(transformed * def.instanceScale, instQuatV) + def.pos;
    ${varyingAssign}
    `
  );
}

export function createSculptureLayerMaterial(
  layerId: SculptureLayerId,
  uniforms: SculptureUniforms
): THREE.MeshStandardMaterial {
  const layerKind = layerId === 'base' ? 0 : layerId === 'erupted' ? 1 : 2;

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: layerId === 'base' ? 0.88 : layerId === 'erupted' ? 0.78 : 0.55,
    metalness: layerId === 'base' ? 0.18 : layerId === 'erupted' ? 0.10 : 0.22,
  });

  material.customProgramCacheKey = () => `mineral-sculpture-layer-v2-${layerId}`;

  material.onBeforeCompile = (shader) => {
    injectVertexDeform(shader, layerKind, uniforms, true);
    Object.assign(shader.uniforms, uniforms);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      ${GLSL_COLOR_RAMP}
      varying float vMove;
      varying float vWeight;
      varying float vRidge;
      varying float vLocalNoise;
      varying float vSeed;
      varying float vFineNoise;
      `
    );

    if (layerKind === 0) {
      // Base Charcoal Terrain: deep obsidian crevices + crisp silver-slate ridge grit
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        float crest = smoothstep(-0.08, 0.62, vRidge + vFineNoise * 0.25);
        float grit = mix(0.68, 1.28, vSeed);
        vec3 rockCol = mix(uBaseDark, uBaseMid, smoothstep(0.0, 0.55, crest) * grit);
        rockCol = mix(rockCol, uBaseHighlight, smoothstep(0.58, 1.0, crest) * 0.82);
        // Subtle cool slate-blue kiss right near the active crater edge
        float edgeKiss = smoothstep(0.10, 0.60, vWeight) * 0.30;
        rockCol = mix(rockCol, uRamp1, edgeKiss * smoothstep(0.28, 0.85, crest));
        // Strong micro-crevice occlusion so shadows sink into velvety mineral black
        float ao = mix(0.18, 1.02, smoothstep(-0.32, 0.62, vRidge + vLocalNoise * 0.28));
        diffuseColor.rgb = rockCol * ao;
        `
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        float mineralRim = smoothstep(0.76, 1.0, vRidge) * 0.032;
        totalEmissiveRadiance += uBaseHighlight * mineralRim;
        `
      );
    } else if (layerKind === 1) {
      // Erupted Colored Organic Mass: moody burgundy/crimson/rust dominance, rare ochre/ivory pockets
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Keep bulk of mass in 0.30..0.72 (deep blood crimson -> dusty rust red -> terracotta)
        // Only the highest billowing ridges reach ochre/gold (0.80..0.95)
        float rawT = clamp(vMove * 0.88 + vLocalNoise * 0.24 - 0.06, 0.0, 1.0);
        float circularT = mix(0.28, 0.78, pow(rawT, 1.25));
        // Rare gold-ochre pocket highlight on extreme folded peaks
        float goldPocket = smoothstep(0.74, 0.96, vLocalNoise) * smoothstep(0.35, 0.75, vFineNoise + 0.35);
        circularT = mix(circularT, 0.94, goldPocket * 0.72);
        // Subtle cool slate-blue fringe along the very outer low-move transition
        float fringeSlate = (1.0 - smoothstep(0.12, 0.28, vMove)) * 0.65;
        circularT = mix(circularT, 0.14, fringeSlate);
        circularT = clamp(circularT + (vSeed - 0.5) * 0.05, 0.02, 0.98);

        vec3 eruptedCol = sampleCircularRamp(circularT);
        // Deep chiaroscuro fold shading for sculpted coral/smoke depth
        float foldAO = mix(0.24, 1.24, smoothstep(0.06, 0.85, vLocalNoise + vWeight * 0.22));
        // Delicate pale mineral salt-and-pepper specks
        float speck = smoothstep(0.962, 1.0, vSeed) * 0.26;
        eruptedCol = mix(eruptedCol * foldAO, uRamp6, speck);
        diffuseColor.rgb = eruptedCol;
        `
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        float rawE = clamp(vMove * 0.88 + vLocalNoise * 0.24 - 0.06, 0.0, 1.0);
        vec3 glowCol = sampleCircularRamp(mix(0.32, 0.84, pow(rawE, 1.2)));
        float crestGlow = smoothstep(0.28, 0.92, vLocalNoise) * smoothstep(0.10, 0.44, vMove);
        totalEmissiveRadiance += glowCol * crestGlow * 0.22;
        `
      );
    } else {
      // Sparse Delicate Floating Debris Specks
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        vec3 tinted = mix(uBaseHighlight * 0.65, uDebrisAccent, smoothstep(0.15, 0.72, vWeight + vSeed * 0.3));
        float hotFleck = smoothstep(0.72, 0.95, vSeed) * vWeight;
        tinted = mix(tinted, uRamp4, hotFleck * 0.72);
        diffuseColor.rgb = tinted * mix(0.45, 1.0, vWeight + vSeed * 0.35);
        `
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        float spark = smoothstep(0.62, 1.0, vSeed) * mix(0.08, 0.35, vWeight);
        totalEmissiveRadiance += uDebrisAccent * spark;
        `
      );
    }
  };

  return material;
}

export function createSculptureDepthMaterial(
  layerId: SculptureLayerId,
  uniforms: SculptureUniforms
): THREE.MeshDepthMaterial {
  const layerKind = layerId === 'base' ? 0 : layerId === 'erupted' ? 1 : 2;
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });

  depthMaterial.customProgramCacheKey = () => `mineral-sculpture-depth-${layerId}`;
  depthMaterial.onBeforeCompile = (shader) => {
    injectVertexDeform(shader, layerKind, uniforms, false);
  };

  return depthMaterial;
}

/**
 * Subtle deep-black volumetric backdrop haze plane mimicking the soft out-of-focus
 * dark crimson/mineral reflection visible in the reference screenshots.
 */
export function createAtmosphericHazeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uTouchX: { value: -0.34 },
      uTouchY: { value: 0.02 },
      uTouchRadius: { value: 0.74 },
      uHazeColor: { value: new THREE.Color('#3a1414') },
      uCoolColor: { value: new THREE.Color('#131b26') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uTouchX;
      uniform float uTouchY;
      uniform float uTouchRadius;
      uniform vec3 uHazeColor;
      uniform vec3 uCoolColor;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * vec2(2.6, 1.6);
        vec2 cursor = vec2(uTouchX, uTouchY) * 0.9;
        float dWarm = length(p - cursor);
        float dCool = length(p + cursor * 0.75);

        float softWave = 0.86 + 0.14 * sin(p.x * 3.0 + uTime * 0.25) * cos(p.y * 4.0 - uTime * 0.18);
        float warmGlow = exp(-dWarm * dWarm * (2.6 - uTouchRadius * 1.1)) * (0.28 + 0.26 * uTouchRadius) * softWave;
        float coolGlow = exp(-dCool * dCool * 2.2) * 0.24 * softWave;

        vec3 col = uHazeColor * warmGlow + uCoolColor * coolGlow;
        // Fade cleanly to pure black before plane borders
        float vig = smoothstep(0.5, 0.16, length(vUv - 0.5));
        gl_FragColor = vec4(col * vig, 1.0);
      }
    `,
  });
}
