import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import {
  DEFAULT_PARAMS,
  DENSITY_TIERS,
  INITIAL_FIELD_STATE,
  PALETTES,
  type SculptureParams,
} from './scene/config';
import { SculptureEngine, type LiveTelemetry } from './scene/SculptureEngine';
import { ZigSimController } from './components/ZigSimController';
import { ParametersDrawer } from './components/ParametersDrawer';

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SculptureEngine | null>(null);

  const [params, setParams] = useState<SculptureParams>(DEFAULT_PARAMS);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [telemetry, setTelemetry] = useState<LiveTelemetry>({
    tx: INITIAL_FIELD_STATE.tx,
    ty: INITIAL_FIELD_STATE.ty,
    rad: INITIAL_FIELD_STATE.rad,
    fps: 60,
    isInteracting: false,
  });

  const handleUpdateParams = useCallback((patch: Partial<SculptureParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);

  // Mount WebGL scene once; isolate canvas from React HUD re-renders
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new SculptureEngine(container, DEFAULT_PARAMS, {
      onTelemetry: (data) => {
        setTelemetry(data);
      },
      onWebGLContextLost: () => setContextLost(true),
      onWebGLContextRestored: () => setContextLost(false),
      onUserInteractionStart: () => {
        setParams((prev) => (prev.autoPulse ? { ...prev, autoPulse: false } : prev));
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push parameter changes into the GPU uniforms / engine without remounting
  useEffect(() => {
    engineRef.current?.updateParams(params);
  }, [params]);

  // Keyboard shortcuts: H hides UI, R resets camera, O toggles orbit, Space toggles auto-pulse
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'h' || e.key === 'H') {
        setUiHidden((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        engineRef.current?.resetCamera();
      } else if (e.key === 'o' || e.key === 'O') {
        setParams((prev) => ({
          ...prev,
          interactionMode: prev.interactionMode === 'interact' ? 'orbit' : 'interact',
        }));
      } else if (e.code === 'Space') {
        e.preventDefault();
        setParams((prev) => ({ ...prev, autoPulse: !prev.autoPulse }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handlePadChange = useCallback((tx: number, ty: number, active: boolean) => {
    engineRef.current?.setVirtualPadInput(tx, ty, active);
  }, []);

  const handleRadiusChange = useCallback((rad: number | null) => {
    engineRef.current?.setManualRadius(rad);
  }, []);

  const handleResetCamera = useCallback(() => {
    engineRef.current?.resetCamera();
  }, []);

  const handleToggleAutoPulse = useCallback(() => {
    setParams((prev) => ({ ...prev, autoPulse: !prev.autoPulse }));
  }, []);

  const activePalette = PALETTES[params.paletteId];
  const densityLabel = DENSITY_TIERS[params.density].totalLabel;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black">
      {/* Dedicated WebGL2 Mount */}
      <div
        ref={mountRef}
        data-testid="sculpture-viewport"
        data-palette={params.paletteId}
        data-density={params.density}
        data-mode={params.interactionMode}
        data-autopulse={String(params.autoPulse)}
        data-tx={telemetry.tx.toFixed(3)}
        data-ty={telemetry.ty.toFixed(3)}
        data-rad={telemetry.rad.toFixed(3)}
        className="absolute inset-0 h-full w-full"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/90 text-center p-6">
          <div className="max-w-sm">
            <h1 className="text-base font-medium text-zinc-100">
              WebGL context paused
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              Graphics context was interrupted. Waiting for restoration or reload the page.
            </p>
          </div>
        </div>
      )}

      {/* Presentation Mode Restore Button when UI is hidden */}
      {uiHidden ? (
        <button
          type="button"
          onClick={() => setUiHidden(false)}
          aria-label="Show controls"
          title="Show UI (H)"
          className="fixed top-4 right-4 z-30 flex items-center gap-1.5 rounded-lg border border-white/15 bg-[rgba(10,11,13,0.75)] px-3 py-1.5 text-xs text-zinc-300 hover:bg-[rgba(20,22,26,0.9)] hover:text-white transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/50"
        >
          <Eye className="h-3.5 w-3.5" />
          Show UI
        </button>
      ) : (
        <>
          {/* Minimal Top-Left Title */}
          <header className="pointer-events-none fixed top-4 left-4 z-20 flex max-w-[calc(100vw-165px)] flex-col gap-0.5 sm:max-w-none">
            <h1 className="truncate text-sm font-semibold tracking-wide text-zinc-100">
              Mineral Field
            </h1>
            <p className="flex items-center gap-1.5 truncate text-[11px] text-zinc-500">
              <span>{activePalette.shortName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tech">{densityLabel} shards</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">
                {params.interactionMode === 'orbit' ? 'Orbit' : 'Interact'}
              </span>
            </p>
          </header>

          {/* Top-Right Collapsible Parameters Drawer */}
          <ParametersDrawer
            params={params}
            fps={telemetry.fps}
            open={drawerOpen}
            onToggleOpen={() => setDrawerOpen((prev) => !prev)}
            onUpdate={handleUpdateParams}
            onResetCamera={handleResetCamera}
            onHideUI={() => setUiHidden(true)}
          />

          {/* Bottom-Left Collapsible ZIG SIM Virtual Controller */}
          <ZigSimController
            telemetry={telemetry}
            autoPulse={params.autoPulse}
            onToggleAutoPulse={handleToggleAutoPulse}
            onPadChange={handlePadChange}
            onRadiusChange={handleRadiusChange}
          />

          {/* Quiet Bottom-Right Interaction Legend */}
          <div className="pointer-events-none fixed bottom-4 right-4 z-10 hidden sm:flex items-center gap-2 text-[11px] text-zinc-500">
            <span>
              {params.interactionMode === 'interact'
                ? 'Move / hold to sculpt'
                : 'Drag to orbit'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Right-drag orbit</span>
            <span aria-hidden="true">·</span>
            <span>Scroll radius</span>
            <span aria-hidden="true">·</span>
            <span>H hide</span>
          </div>
        </>
      )}
    </main>
  );
}
