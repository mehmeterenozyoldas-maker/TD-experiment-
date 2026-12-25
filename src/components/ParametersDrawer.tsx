import React from 'react';
import {
  EyeOff,
  Hand,
  Orbit,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DENSITY_TIERS,
  PALETTE_LIST,
  type DensityTier,
  type PaletteId,
  type SculptureParams,
} from '../scene/config';

interface ParametersDrawerProps {
  params: SculptureParams;
  fps: number;
  open: boolean;
  onToggleOpen: () => void;
  onUpdate: (patch: Partial<SculptureParams>) => void;
  onResetCamera: () => void;
  onHideUI: () => void;
}

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  format = (v) => v.toFixed(2),
  onChange,
}) => (
  <div className="flex flex-col gap-0.5">
    <div className="flex items-center justify-between text-[11px]">
      <label htmlFor={id} className="text-zinc-400">
        {label}
      </label>
      <span className="font-mono-tech text-zinc-200">{format(value)}</span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="td-slider"
    />
  </div>
);

const DENSITY_KEYS: DensityTier[] = ['low', 'medium', 'high'];

export const ParametersDrawer: React.FC<ParametersDrawerProps> = ({
  params,
  fps,
  open,
  onToggleOpen,
  onUpdate,
  onResetCamera,
  onHideUI,
}) => {
  return (
    <div className="fixed top-4 right-4 z-20 flex flex-col items-end gap-2">
      {/* Compact top-right utility strip */}
      <div className="flex items-center gap-1 rounded-lg border border-white/12 bg-[rgba(10,11,13,0.88)] p-1 sm:gap-1.5">
        <span
          className="hidden sm:inline px-2 font-mono-tech text-[11px] text-zinc-400 whitespace-nowrap shrink-0"
          data-testid="fps-readout"
        >
          {fps > 0 ? `${fps} fps` : '— fps'}
        </span>
        <span className="hidden sm:block h-3.5 w-px bg-white/12" aria-hidden="true" />
        <button
          type="button"
          onClick={onHideUI}
          aria-label="Hide all UI overlays"
          title="Hide UI (H)"
          className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/8 hover:text-zinc-100 transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/50"
        >
          <EyeOff className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={open}
          aria-controls="parameters-panel"
          className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/50 ${
            open
              ? 'bg-white/14 text-white'
              : 'text-zinc-200 hover:bg-white/8'
          }`}
        >
          {open ? (
            <>
              <X className="h-3.5 w-3.5" />
              Close
            </>
          ) : (
            <>
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Controls
            </>
          )}
        </button>
      </div>

      {/* Collapsible Parameters Panel */}
      {open && (
        <aside
          id="parameters-panel"
          aria-label="Sculpture Parameters"
          className="td-scroll w-[268px] max-h-[calc(100vh-88px)] overflow-y-auto rounded-xl border border-white/12 bg-[rgba(10,11,13,0.90)] p-3.5 text-zinc-200 flex flex-col gap-3.5"
        >
          {/* Section 1: Interaction */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium text-zinc-200">Interaction</h2>
              <button
                type="button"
                onClick={onResetCamera}
                className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors whitespace-nowrap"
                title="Reset camera (R)"
              >
                <RotateCcw className="h-3 w-3" />
                Reset View
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.05] p-1">
              <button
                type="button"
                aria-pressed={params.interactionMode === 'interact'}
                onClick={() => onUpdate({ interactionMode: 'interact' })}
                className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  params.interactionMode === 'interact'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
                Interact
              </button>
              <button
                type="button"
                aria-pressed={params.interactionMode === 'orbit'}
                onClick={() => onUpdate({ interactionMode: 'orbit' })}
                className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  params.interactionMode === 'orbit'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Orbit className="h-3.5 w-3.5" />
                Orbit Camera
              </button>
            </div>

            <SliderRow
              id="ctrl-smoothing"
              label="Smoothing / Filter"
              value={params.smoothing}
              min={0.02}
              max={0.32}
              step={0.01}
              onChange={(v) => onUpdate({ smoothing: v })}
            />
            <SliderRow
              id="ctrl-field-radius"
              label="Field Radius"
              value={params.fieldRadius}
              min={0.18}
              max={0.85}
              step={0.01}
              onChange={(v) => onUpdate({ fieldRadius: v })}
            />
            <SliderRow
              id="ctrl-displacement"
              label="Displacement Strength"
              value={params.displacementStrength}
              min={0.25}
              max={1.9}
              step={0.02}
              onChange={(v) => onUpdate({ displacementStrength: v })}
            />
          </section>

          <hr className="border-white/8" />

          {/* Section 2: Noise & Aesthetics */}
          <section className="flex flex-col gap-2.5">
            <h2 className="text-xs font-medium text-zinc-200">Noise & Lighting</h2>
            <SliderRow
              id="ctrl-terrain-amp"
              label="Terrain Amplitude"
              value={params.terrainAmplitude}
              min={0.05}
              max={0.55}
              step={0.01}
              onChange={(v) => onUpdate({ terrainAmplitude: v })}
            />
            <SliderRow
              id="ctrl-turbulence"
              label="Eruption Turbulence"
              value={params.eruptionTurbulence}
              min={0.15}
              max={1.35}
              step={0.02}
              onChange={(v) => onUpdate({ eruptionTurbulence: v })}
            />
            <SliderRow
              id="ctrl-threshold"
              label="Move Threshold"
              value={params.moveThreshold}
              min={0.04}
              max={0.45}
              step={0.01}
              onChange={(v) => onUpdate({ moveThreshold: v })}
            />
            <SliderRow
              id="ctrl-bloom"
              label="Bloom Intensity"
              value={params.bloomIntensity}
              min={0}
              max={1.1}
              step={0.02}
              onChange={(v) => onUpdate({ bloomIntensity: v })}
            />
            <SliderRow
              id="ctrl-light-angle"
              label="Light Angle"
              value={params.lightAngle}
              min={-180}
              max={180}
              step={1}
              format={(v) => `${Math.round(v)}°`}
              onChange={(v) => onUpdate({ lightAngle: v })}
            />
          </section>

          <hr className="border-white/8" />

          {/* Section 3: Palette Presets */}
          <section className="flex flex-col gap-2">
            <h2 className="text-xs font-medium text-zinc-200">Color Palette</h2>
            <div className="flex flex-col gap-1.5">
              {PALETTE_LIST.map((palette) => {
                const active = params.paletteId === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdate({ paletteId: palette.id as PaletteId })}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'bg-white/12 text-white border border-white/25'
                        : 'bg-white/[0.03] text-zinc-400 border border-transparent hover:bg-white/[0.07] hover:text-zinc-200'
                    }`}
                  >
                    <span className="truncate pr-2">{palette.name}</span>
                    <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                      {palette.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3 w-3 rounded-[2px]"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-white/8" />

          {/* Section 4: Performance / Point Density */}
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium text-zinc-200">Point Density</h2>
              <span className="font-mono-tech text-[11px] text-zinc-400">
                {DENSITY_TIERS[params.density].totalLabel} pts
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/[0.05] p-1">
              {DENSITY_KEYS.map((tierId) => {
                const tier = DENSITY_TIERS[tierId];
                const active = params.density === tierId;
                return (
                  <button
                    key={tierId}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdate({ density: tierId })}
                    className={`rounded-md py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {tier.label} {tier.totalLabel}
                  </button>
                );
              })}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
};
