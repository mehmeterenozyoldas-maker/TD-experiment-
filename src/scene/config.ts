export type DensityTier = 'low' | 'medium' | 'high';
export type InteractionMode = 'interact' | 'orbit';
export type PaletteId = 'volcanic' | 'abyss' | 'solar';

export interface DensityConfig {
  id: DensityTier;
  label: string;
  slabCount: number;
  debrisCount: number;
  totalLabel: string;
  shardScale: number;
}

export const DENSITY_TIERS: Record<DensityTier, DensityConfig> = {
  low: {
    id: 'low',
    label: 'Low',
    slabCount: 13500,
    debrisCount: 1500,
    totalLabel: '15k',
    shardScale: 1.38,
  },
  medium: {
    id: 'medium',
    label: 'Med',
    slabCount: 31500,
    debrisCount: 3500,
    totalLabel: '35k',
    shardScale: 1.0,
  },
  high: {
    id: 'high',
    label: 'High',
    slabCount: 54000,
    debrisCount: 6000,
    totalLabel: '60k',
    shardScale: 0.82,
  },
};

export interface PaletteDef {
  id: PaletteId;
  name: string;
  shortName: string;
  swatches: [string, string, string, string];
  baseDark: string;
  baseMid: string;
  baseHighlight: string;
  /** 7-stop procedural circular ramp for erupted organic mass */
  ramp: [string, string, string, string, string, string, string];
  debrisAccent: string;
  keyLightColor: string;
  fillLightColor: string;
  rimLightColor: string;
  hazeColor: string;
  accentHex: string;
}

export const PALETTES: Record<PaletteId, PaletteDef> = {
  volcanic: {
    id: 'volcanic',
    name: 'Volcanic Rust & Slate',
    shortName: 'Volcanic',
    swatches: ['#2b3744', '#5c1416', '#8f302b', '#c28b2d'],
    baseDark: '#0a0b0e',
    baseMid: '#1f2228',
    baseHighlight: '#5f6b7a',
    ramp: [
      '#131820', // deep obsidian-slate
      '#354656', // muted slate blue
      '#3d0d11', // deep velvet burgundy
      '#6b191c', // dark blood crimson
      '#8f322f', // dusty crimson / rust red
      '#a86234', // muted ochre-terracotta
      '#d4b08c', // rare warm ivory-gold tip
    ],
    debrisAccent: '#cdbcb0',
    keyLightColor: '#ffefe0',
    fillLightColor: '#1b2430',
    rimLightColor: '#566a80',
    hazeColor: '#290d0e',
    accentHex: '#9e3e36',
  },
  abyss: {
    id: 'abyss',
    name: 'Bioluminescent Abyss',
    shortName: 'Abyss',
    swatches: ['#152438', '#4d3a8f', '#1795a8', '#6de6d0'],
    baseDark: '#11161d',
    baseMid: '#283644',
    baseHighlight: '#5b7e96',
    ramp: [
      '#131f33',
      '#392c78',
      '#583d9e',
      '#14647a',
      '#1ca7b8',
      '#5de0c8',
      '#d8faf3',
    ],
    debrisAccent: '#c4f8f0',
    keyLightColor: '#edf7ff',
    fillLightColor: '#1f2847',
    rimLightColor: '#3c9eb5',
    hazeColor: '#0e2838',
    accentHex: '#2dd4bf',
  },
  solar: {
    id: 'solar',
    name: 'Solar Ember',
    shortName: 'Solar',
    swatches: ['#2b1a14', '#9e2812', '#e06d1b', '#f7d154'],
    baseDark: '#181412',
    baseMid: '#3d332f',
    baseHighlight: '#857063',
    ramp: [
      '#241410',
      '#522014',
      '#992612',
      '#d45218',
      '#eb8d1e',
      '#f5c742',
      '#fff0c7',
    ],
    debrisAccent: '#ffe8b5',
    keyLightColor: '#fff2de',
    fillLightColor: '#36231c',
    rimLightColor: '#d97a38',
    hazeColor: '#3b180b',
    accentHex: '#f59e0b',
  },
};

export const PALETTE_LIST: PaletteDef[] = [
  PALETTES.volcanic,
  PALETTES.abyss,
  PALETTES.solar,
];

export interface SculptureParams {
  interactionMode: InteractionMode;
  smoothing: number;
  fieldRadius: number;
  displacementStrength: number;
  terrainAmplitude: number;
  eruptionTurbulence: number;
  moveThreshold: number;
  bloomIntensity: number;
  lightAngle: number;
  paletteId: PaletteId;
  density: DensityTier;
  autoPulse: boolean;
}

export const DEFAULT_PARAMS: SculptureParams = {
  interactionMode: 'interact',
  smoothing: 0.09,
  fieldRadius: 0.44,
  displacementStrength: 0.92,
  terrainAmplitude: 0.24,
  eruptionTurbulence: 0.58,
  moveThreshold: 0.14,
  bloomIntensity: 0.28,
  lightAngle: 42,
  paletteId: 'volcanic',
  density: 'medium',
  autoPulse: true,
};

export interface FieldTarget {
  /** Slab X coordinate in [-1, 1] */
  tx: number;
  /** Slab Y coordinate in [-0.5, 0.5] */
  ty: number;
  /** Normalized touch radius / pressure in [0, 1] */
  rad: number;
}

export const INITIAL_FIELD_STATE: FieldTarget = {
  tx: -0.34,
  ty: 0.02,
  rad: 0.74,
};

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Frame-rate independent exponential smoothing factor (Gaussian-like damping).
 * `smoothing` in [0.01, 0.4] behaves like per-60Hz-frame lerp alpha.
 */
export function dampValue(
  current: number,
  target: number,
  smoothing: number,
  dt: number
): number {
  const safeDt = clamp(dt, 0, 0.1);
  const s = clamp(smoothing, 0.005, 0.99);
  const k = -Math.log(1 - s) * 60;
  const alpha = 1 - Math.exp(-k * safeDt);
  return current + (target - current) * alpha;
}

/** Maps normalized [0, 1] touch-pad coords (y=0 top, y=1 bottom) to slab [-1,1] x [-0.5,0.5]. */
export function mapNormalizedToSlab(nx: number, ny: number): { tx: number; ty: number } {
  const cx = clamp(nx, 0, 1);
  const cy = clamp(ny, 0, 1);
  return {
    tx: cx * 2 - 1,
    ty: (0.5 - cy),
  };
}

/** Inverse mapping from slab coords [-1,1] x [-0.5,0.5] to normalized [0,1] touch-pad coords. */
export function mapSlabToNormalized(tx: number, ty: number): { nx: number; ny: number } {
  return {
    nx: clamp((tx + 1) * 0.5, 0, 1),
    ny: clamp(0.5 - ty, 0, 1),
  };
}

/**
 * Computes an organic figure-8 / drift state for Auto-Pulse demo mode.
 * At time = 0, positions the field on the left side (-0.34, 0.02) with strong
 * radius so the initial frame mirrors the dramatic crimson/charcoal split.
 */
export function computeAutoPulseState(timeSeconds: number): FieldTarget {
  const tx = -0.34 * Math.cos(timeSeconds * 0.24) + 0.18 * Math.sin(timeSeconds * 0.13);
  const ty = 0.16 * Math.sin(timeSeconds * 0.31 + 0.15);
  const rad = 0.68 + 0.22 * (0.5 + 0.5 * Math.cos(timeSeconds * 0.42));
  return {
    tx: clamp(tx, -0.88, 0.88),
    ty: clamp(ty, -0.4, 0.4),
    rad: clamp(rad, 0.15, 1.0),
  };
}

/** Computes world-space position of the primary oblique DirectionalLight. */
export function computeLightPosition(
  angleDeg: number,
  elevationDeg = 38,
  distance = 4.2
): [number, number, number] {
  const az = (angleDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const horiz = Math.cos(el) * distance;
  return [
    Math.sin(az) * horiz,
    Math.sin(el) * distance,
    Math.cos(az) * horiz,
  ];
}
