import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Smartphone } from 'lucide-react';
import { mapNormalizedToSlab, mapSlabToNormalized } from '../scene/config';
import type { LiveTelemetry } from '../scene/SculptureEngine';

interface ZigSimControllerProps {
  telemetry: LiveTelemetry;
  autoPulse: boolean;
  onToggleAutoPulse: () => void;
  onPadChange: (tx: number, ty: number, active: boolean) => void;
  onRadiusChange: (rad: number | null) => void;
}

export const ZigSimController: React.FC<ZigSimControllerProps> = ({
  telemetry,
  autoPulse,
  onToggleAutoPulse,
  onPadChange,
  onRadiusChange,
}) => {
  const [expanded, setExpanded] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [dragging, setDragging] = useState(false);
  const [lockedRadius, setLockedRadius] = useState<number | null>(null);
  const padRef = useRef<HTMLDivElement>(null);

  const norm = mapSlabToNormalized(telemetry.tx, telemetry.ty);
  const displayRad = lockedRadius ?? telemetry.rad;

  const updateFromPointer = (clientX: number, clientY: number, active: boolean) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (clientX - rect.left) / Math.max(1, rect.width);
    const ny = (clientY - rect.top) / Math.max(1, rect.height);
    const { tx, ty } = mapNormalizedToSlab(nx, ny);
    onPadChange(tx, ty, active);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromPointer(e.clientX, e.clientY, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    updateFromPointer(e.clientX, e.clientY, true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    const { tx, ty } = mapNormalizedToSlab(norm.nx, norm.ny);
    onPadChange(tx, ty, false);
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setLockedRadius(val);
    onRadiusChange(val);
  };

  const handleReleaseRadius = () => {
    setLockedRadius(null);
    onRadiusChange(null);
  };

  const ringPx = 14 + displayRad * 34;

  return (
    <aside
      aria-label="ZIG SIM Virtual Controller"
      className="fixed bottom-4 left-4 z-20 w-[212px] rounded-xl border border-white/12 bg-[rgba(10,11,13,0.88)] text-zinc-200 transition-transform duration-200"
    >
      {/* Header */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-label={expanded ? 'Collapse ZIG SIM controller' : 'Expand ZIG SIM controller'}
        className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-white/[0.04] rounded-xl transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-teal-400"
      >
        <span className="flex items-center gap-2 text-xs font-medium tracking-wide text-zinc-200 whitespace-nowrap">
          <Smartphone className="h-3.5 w-3.5 text-teal-400 shrink-0" />
          ZIG SIM Controller
        </span>
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
        ) : (
          <ChevronUp className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-1 flex flex-col gap-2.5 border-t border-white/8">
          {/* Interactive 2D Touch Pad matching 2:1 slab */}
          <div
            ref={padRef}
            role="application"
            aria-label="Virtual 2D touch pad for sculpture field"
            data-testid="zigsim-pad"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative aspect-[2/1] w-full rounded-lg border border-teal-500/25 bg-[rgba(5,9,10,0.95)] overflow-hidden cursor-crosshair touch-none"
          >
            {/* Subtle technical crosshair grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(45,212,191,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(45,212,191,0.09) 1px, transparent 1px)',
                backgroundSize: '25% 50%',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-0 right-0 h-px bg-teal-400/20"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px bg-teal-400/20"
            />

            {/* Live field ring & indicator */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-teal-400/65 bg-teal-400/12"
              style={{
                left: `${norm.nx * 100}%`,
                top: `${norm.ny * 100}%`,
                width: `${ringPx}px`,
                height: `${ringPx}px`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-300"
              style={{
                left: `${norm.nx * 100}%`,
                top: `${norm.ny * 100}%`,
              }}
            />
          </div>

          {/* Monospace Readouts */}
          <div className="grid grid-cols-3 gap-1 font-mono-tech text-[11px] leading-tight">
            <div className="flex flex-col">
              <span className="text-[10px] text-zinc-500">tx</span>
              <span className="text-teal-300" data-testid="readout-tx">
                {norm.nx.toFixed(3)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-zinc-500">ty</span>
              <span className="text-teal-300" data-testid="readout-ty">
                {norm.ny.toFixed(3)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-zinc-500">rad</span>
              <span className="text-teal-300" data-testid="readout-rad">
                {displayRad.toFixed(3)}
              </span>
            </div>
          </div>

          {/* Touch Radius / Pressure Slider */}
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="zigsim-radius" className="text-zinc-400">
                Touch Radius
              </label>
              {lockedRadius !== null ? (
                <button
                  type="button"
                  onClick={handleReleaseRadius}
                  className="text-[10px] text-teal-400 hover:text-teal-300 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Release
                </button>
              ) : (
                <span className="font-mono-tech text-[10px] text-zinc-500">auto</span>
              )}
            </div>
            <input
              id="zigsim-radius"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={displayRad}
              onChange={handleSliderChange}
              className="td-slider td-slider-teal"
            />
          </div>

          {/* Auto-Pulse Demo Toggle */}
          <button
            type="button"
            onClick={onToggleAutoPulse}
            aria-pressed={autoPulse}
            className={`w-full rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline focus-visible:outline-1 focus-visible:outline-teal-400 ${
              autoPulse
                ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                : 'bg-white/[0.05] text-zinc-400 border border-white/10 hover:text-zinc-200 hover:bg-white/[0.08]'
            }`}
          >
            {autoPulse ? 'Auto-Pulse Active' : 'Enable Auto-Pulse'}
          </button>
        </div>
      )}
    </aside>
  );
};
