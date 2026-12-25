import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  DENSITY_TIERS,
  INITIAL_FIELD_STATE,
  PALETTES,
  clamp,
  computeAutoPulseState,
  computeLightPosition,
  dampValue,
  type DensityTier,
  type FieldTarget,
  type SculptureParams,
} from './config';
import { generateDebrisAttributes, generateSlabAttributes } from './attributes';
import {
  applyPaletteToUniforms,
  createAtmosphericHazeMaterial,
  createSculptureDepthMaterial,
  createSculptureLayerMaterial,
  createSculptureUniforms,
  type SculptureUniforms,
} from './shaders';

export interface LiveTelemetry {
  tx: number;
  ty: number;
  rad: number;
  fps: number;
  isInteracting: boolean;
}

export interface SculptureEngineCallbacks {
  onTelemetry: (data: LiveTelemetry) => void;
  onWebGLContextLost?: () => void;
  onWebGLContextRestored?: () => void;
  onUserInteractionStart?: () => void;
}

/** Detect CPU/software WebGL renderers (SwiftShader, llvmpipe, etc.). */
function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Pre-allocated scratch math helpers (zero GC in render loop)
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _localPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _worldPlane = new THREE.Plane();
const _hitWorld = new THREE.Vector3();
const _hitLocal = new THREE.Vector3();
const _identityMatrix = new THREE.Matrix4();

export class SculptureEngine {
  private container: HTMLElement;
  private callbacks: SculptureEngineCallbacks;
  private params: SculptureParams;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private pmremEnv: THREE.WebGLRenderTarget;

  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private sculptureGroup: THREE.Group;
  private hazeMesh: THREE.Mesh;
  private hazeMaterial: THREE.ShaderMaterial;

  private uniforms: SculptureUniforms;
  private baseMesh: THREE.InstancedMesh | null = null;
  private eruptedMesh: THREE.InstancedMesh | null = null;
  private debrisMesh: THREE.InstancedMesh | null = null;
  private currentDensity: DensityTier;
  private disposedResources: Array<{ dispose: () => void }> = [];

  // Simulation & damping state
  private fieldCurrent: FieldTarget = { ...INITIAL_FIELD_STATE };
  private fieldTarget: FieldTarget = { ...INITIAL_FIELD_STATE };
  private isPointerDown = false;
  private isHoveringCanvas = false;
  private isPadActive = false;
  private manualRadOverride: number | null = null;
  private lastUserInteractionTime = -999;

  // Timing & pacing
  private startPerf = performance.now();
  private lastFramePerf = performance.now();
  private simTime = 0;
  private frameId = 0;
  private isTimeoutHandle = false;
  private isDisposed = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lastTelemetryPush = 0;
  private currentFps = 60;

  // Bound event listeners
  private resizeObserver: ResizeObserver;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerUpBound: () => void;
  private handlePointerLeaveBound: () => void;
  private handleWheelBound: (e: WheelEvent) => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  constructor(
    container: HTMLElement,
    initialParams: SculptureParams,
    callbacks: SculptureEngineCallbacks
  ) {
    this.container = container;
    this.params = { ...initialParams };
    this.callbacks = callbacks;
    this.currentDensity = initialParams.density;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    // 1. Renderer setup (WebGL2, ACESFilmic, sRGB, software-WebGL guard)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // 2. Scene & procedural RoomEnvironment IBL
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.08);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremEnv.texture;
    this.scene.environmentIntensity = 0.16;
    pmremGenerator.dispose();

    // 3. Camera framed obliquely across the 2x1 floating sculpture with generous black void
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    this.camera.position.set(0.26, 0.44, 3.42);

    // 4. OrbitControls (active in Orbit mode or via right-click/two-finger drag)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0.0, 0.04, 0.06);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.25;
    this.controls.maxDistance = 6.0;
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.syncOrbitMouseButtons();
    this.controls.update();

    // 5. Three-point studio lighting rig (1 shadow caster with tight frustum)
    const palette = PALETTES[initialParams.paletteId];
    this.fillLight = new THREE.HemisphereLight(
      palette.fillLightColor,
      '#050507',
      0.48
    );
    this.scene.add(this.fillLight);

    this.keyLight = new THREE.DirectionalLight(palette.keyLightColor, 2.75);
    const [lx, ly, lz] = computeLightPosition(initialParams.lightAngle, 38, 4.2);
    this.keyLight.position.set(lx, ly, lz);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 9.0;
    this.keyLight.shadow.camera.left = -1.75;
    this.keyLight.shadow.camera.right = 1.75;
    this.keyLight.shadow.camera.top = 1.45;
    this.keyLight.shadow.camera.bottom = -1.45;
    this.keyLight.shadow.radius = 3.2;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.014;
    this.scene.add(this.keyLight);

    // Subtle cool rim/backlight to separate dark charcoal ridges from pure black void
    this.rimLight = new THREE.DirectionalLight(palette.rimLightColor, 0.85);
    this.rimLight.position.set(-2.4, -0.8, -2.8);
    this.scene.add(this.rimLight);

    // 6. Subtle deep atmospheric haze plane behind sculpture
    this.hazeMaterial = createAtmosphericHazeMaterial();
    this.hazeMaterial.uniforms.uHazeColor.value.set(palette.hazeColor);
    const hazeGeo = new THREE.PlaneGeometry(5.6, 3.4);
    this.hazeMesh = new THREE.Mesh(hazeGeo, this.hazeMaterial);
    this.hazeMesh.position.set(0, -0.08, -0.92);
    this.disposedResources.push(hazeGeo);
    this.scene.add(this.hazeMesh);

    // 7. Sculpture group (tilted obliquely for cinematic 3/4 sculptural silhouette)
    this.sculptureGroup = new THREE.Group();
    this.sculptureGroup.rotation.x = -Math.PI * 0.28;
    this.sculptureGroup.rotation.z = -0.07;
    this.sculptureGroup.position.set(0.0, -0.02, 0.0);
    this.scene.add(this.sculptureGroup);

    // 8. Shared GPU shader uniforms + 3 InstancedMesh layers
    this.uniforms = createSculptureUniforms(palette);
    this.syncUniformsFromParams();
    this.buildLayers(initialParams.density);

    // 9. Post-processing (EffectComposer + UnrealBloomPass + OutputPass) on GPU
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, width >> 1), Math.max(1, height >> 1)),
        initialParams.bloomIntensity,
        0.58,
        0.34
      );
      this.composer.addPass(this.bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);
    }

    // Pre-warm shaders once on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 10. Event listeners
    this.handlePointerMoveBound = this.handlePointerMove.bind(this);
    this.handlePointerDownBound = this.handlePointerDown.bind(this);
    this.handlePointerUpBound = this.handlePointerUp.bind(this);
    this.handlePointerLeaveBound = this.handlePointerLeave.bind(this);
    this.handleWheelBound = this.handleWheel.bind(this);
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.cancelScheduledFrame();
      this.callbacks.onWebGLContextLost?.();
    };
    this.handleContextRestoredBound = () => {
      this.callbacks.onWebGLContextRestored?.();
      this.scheduleNextFrame();
    };

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.handlePointerMoveBound);
    el.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    el.addEventListener('pointerleave', this.handlePointerLeaveBound);
    el.addEventListener('wheel', this.handleWheelBound, { passive: true });
    el.addEventListener('webglcontextlost', this.handleContextLostBound, false);
    el.addEventListener('webglcontextrestored', this.handleContextRestoredBound, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Kick off loop immediately
    this.tick();
  }

  private syncOrbitMouseButtons(): void {
    if (this.params.interactionMode === 'orbit') {
      this.controls.enabled = true;
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      this.renderer.domElement.style.cursor = 'grab';
    } else {
      // In Interact mode: left-drag controls the volumetric field; right-drag / wheel orbits/zooms
      this.controls.enabled = true;
      this.controls.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      this.renderer.domElement.style.cursor = 'crosshair';
    }
  }

  private disposeLayerMeshes(): void {
    const meshes = [this.baseMesh, this.eruptedMesh, this.debrisMesh];
    for (const mesh of meshes) {
      if (!mesh) continue;
      this.sculptureGroup.remove(mesh);
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
      if (mesh.customDepthMaterial) {
        mesh.customDepthMaterial.dispose();
      }
    }
    this.baseMesh = null;
    this.eruptedMesh = null;
    this.debrisMesh = null;
  }

  private buildLayers(densityTier: DensityTier): void {
    this.disposeLayerMeshes();
    const cfg = DENSITY_TIERS[densityTier];
    this.currentDensity = densityTier;
    this.uniforms.uShardScale.value = cfg.shardScale;

    // Generate deterministic per-instance attributes once
    const slabAttrs = generateSlabAttributes(cfg.slabCount, 1337);
    const debrisAttrs = generateDebrisAttributes(cfg.debrisCount, 7331);

    const posAttr = new THREE.InstancedBufferAttribute(slabAttrs.initialPos, 3);
    const rotAttr = new THREE.InstancedBufferAttribute(slabAttrs.randomRot, 4);
    const seedAttr = new THREE.InstancedBufferAttribute(slabAttrs.randomSeed, 1);

    // Layer 1: Base Charcoal Terrain (fine micro-grain mineral cubes)
    const baseGeo = new THREE.BoxGeometry(0.0076, 0.0062, 0.0060);
    baseGeo.setAttribute('aInitialPos', posAttr);
    baseGeo.setAttribute('aRandomRot', rotAttr);
    baseGeo.setAttribute('aRandomSeed', seedAttr);
    const baseMat = createSculptureLayerMaterial('base', this.uniforms);
    const baseDepth = createSculptureDepthMaterial('base', this.uniforms);

    this.baseMesh = new THREE.InstancedMesh(baseGeo, baseMat, cfg.slabCount);
    this.baseMesh.customDepthMaterial = baseDepth;
    this.baseMesh.castShadow = !this.isSoftwareGl;
    this.baseMesh.receiveShadow = !this.isSoftwareGl;
    this.baseMesh.frustumCulled = false;

    // Layer 2: Erupted Colored Organic Mass (shares identical instance buffers)
    const eruptedGeo = new THREE.BoxGeometry(0.0072, 0.0058, 0.0052);
    eruptedGeo.setAttribute('aInitialPos', posAttr);
    eruptedGeo.setAttribute('aRandomRot', rotAttr);
    eruptedGeo.setAttribute('aRandomSeed', seedAttr);
    const eruptedMat = createSculptureLayerMaterial('erupted', this.uniforms);
    const eruptedDepth = createSculptureDepthMaterial('erupted', this.uniforms);

    this.eruptedMesh = new THREE.InstancedMesh(
      eruptedGeo,
      eruptedMat,
      cfg.slabCount
    );
    this.eruptedMesh.customDepthMaterial = eruptedDepth;
    this.eruptedMesh.castShadow = !this.isSoftwareGl;
    this.eruptedMesh.receiveShadow = !this.isSoftwareGl;
    this.eruptedMesh.frustumCulled = false;

    // Fill identity matrices (all positioning/rotation runs 100% in GLSL)
    for (let i = 0; i < cfg.slabCount; i++) {
      this.baseMesh.setMatrixAt(i, _identityMatrix);
      this.eruptedMesh.setMatrixAt(i, _identityMatrix);
    }
    this.baseMesh.instanceMatrix.needsUpdate = true;
    this.eruptedMesh.instanceMatrix.needsUpdate = true;

    // Layer 3: Sparse Floating Debris Shards (delicate elongated pinpoint flecks)
    const debrisGeo = new THREE.BoxGeometry(0.0085, 0.0032, 0.0016);
    debrisGeo.setAttribute(
      'aInitialPos',
      new THREE.InstancedBufferAttribute(debrisAttrs.initialPos, 3)
    );
    debrisGeo.setAttribute(
      'aRandomRot',
      new THREE.InstancedBufferAttribute(debrisAttrs.randomRot, 4)
    );
    debrisGeo.setAttribute(
      'aRandomSeed',
      new THREE.InstancedBufferAttribute(debrisAttrs.randomSeed, 1)
    );
    const debrisMat = createSculptureLayerMaterial('debris', this.uniforms);
    const debrisDepth = createSculptureDepthMaterial('debris', this.uniforms);

    this.debrisMesh = new THREE.InstancedMesh(
      debrisGeo,
      debrisMat,
      cfg.debrisCount
    );
    this.debrisMesh.customDepthMaterial = debrisDepth;
    this.debrisMesh.castShadow = !this.isSoftwareGl;
    this.debrisMesh.receiveShadow = !this.isSoftwareGl;
    this.debrisMesh.frustumCulled = false;
    for (let i = 0; i < cfg.debrisCount; i++) {
      this.debrisMesh.setMatrixAt(i, _identityMatrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    this.sculptureGroup.add(this.baseMesh);
    this.sculptureGroup.add(this.eruptedMesh);
    this.sculptureGroup.add(this.debrisMesh);
  }

  private syncUniformsFromParams(): void {
    const palette = PALETTES[this.params.paletteId];
    applyPaletteToUniforms(this.uniforms, palette);
    this.uniforms.uFieldRadius.value = this.params.fieldRadius;
    this.uniforms.uDisplacementStrength.value = this.params.displacementStrength;
    this.uniforms.uTerrainAmplitude.value = this.params.terrainAmplitude;
    this.uniforms.uEruptionTurbulence.value = this.params.eruptionTurbulence;
    this.uniforms.uMoveThreshold.value = this.params.moveThreshold;

    this.keyLight.color.set(palette.keyLightColor);
    const [lx, ly, lz] = computeLightPosition(this.params.lightAngle, 38, 4.2);
    this.keyLight.position.set(lx, ly, lz);
    this.fillLight.color.set(palette.fillLightColor);
    this.rimLight.color.set(palette.rimLightColor);
    this.hazeMaterial.uniforms.uHazeColor.value.set(palette.hazeColor);

    if (this.bloomPass) {
      this.bloomPass.strength = this.params.bloomIntensity;
    }

    this.syncOrbitMouseButtons();
  }

  public updateParams(next: SculptureParams): void {
    const densityChanged = next.density !== this.currentDensity;
    this.params = { ...next };
    this.syncUniformsFromParams();
    if (densityChanged) {
      this.buildLayers(next.density);
    }
  }

  /** Called by the ZIG SIM virtual phone touch pad. */
  public setVirtualPadInput(tx: number, ty: number, active: boolean): void {
    this.isPadActive = active;
    if (active) {
      this.lastUserInteractionTime = this.simTime;
      this.fieldTarget.tx = clamp(tx, -1, 1);
      this.fieldTarget.ty = clamp(ty, -0.5, 0.5);
      if (this.manualRadOverride === null) {
        this.fieldTarget.rad = 0.85;
      }
      if (this.params.autoPulse) {
        this.callbacks.onUserInteractionStart?.();
      }
    }
  }

  /** Called by the ZIG SIM radius slider. */
  public setManualRadius(rad: number | null): void {
    this.manualRadOverride = rad;
    if (rad !== null) {
      this.lastUserInteractionTime = this.simTime;
      this.fieldTarget.rad = clamp(rad, 0, 1);
    }
  }

  public resetCamera(): void {
    const aspect = this.camera.aspect || 1.6;
    const zScale = aspect < 1.0 ? Math.min(2.05, 1.15 / Math.max(0.45, aspect)) : 1.0;
    this.camera.position.set(0.26 * zScale, 0.44 * zScale, 3.42 * zScale);
    this.controls.target.set(0.0, 0.04, 0.06);
    this.controls.update();
  }

  private raycastSlabPlane(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.sculptureGroup.updateMatrixWorld();
    _worldPlane.copy(_localPlane).applyMatrix4(this.sculptureGroup.matrixWorld);
    _raycaster.setFromCamera(_ndc, this.camera);

    const hit = _raycaster.ray.intersectPlane(_worldPlane, _hitWorld);
    if (!hit) return false;

    _hitLocal.copy(_hitWorld);
    this.sculptureGroup.worldToLocal(_hitLocal);
    this.fieldTarget.tx = clamp(_hitLocal.x, -1.05, 1.05);
    this.fieldTarget.ty = clamp(_hitLocal.y, -0.55, 0.55);
    return true;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.params.interactionMode !== 'interact') return;
    if (this.isPadActive) return;

    this.isHoveringCanvas = true;
    const hit = this.raycastSlabPlane(e.clientX, e.clientY);
    if (hit) {
      this.lastUserInteractionTime = this.simTime;
      if (this.params.autoPulse && this.isPointerDown) {
        this.callbacks.onUserInteractionStart?.();
      }
      if (e.pointerType === 'touch') {
        // Use contact width/height if supported by mobile screen
        const pressureRad = clamp(
          Math.max(e.width || 0, e.height || 0) / 70 + (e.pressure || 0) * 0.4,
          0.35,
          1.0
        );
        this.fieldTarget.rad = pressureRad;
      } else if (this.isPointerDown) {
        this.fieldTarget.rad = 1.0;
      } else if (this.manualRadOverride === null) {
        this.fieldTarget.rad = 0.56;
      }
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.params.interactionMode !== 'interact' || e.button !== 0) return;
    this.isPointerDown = true;
    this.isHoveringCanvas = true;
    this.lastUserInteractionTime = this.simTime;
    if (this.raycastSlabPlane(e.clientX, e.clientY)) {
      this.fieldTarget.rad = this.manualRadOverride !== null ? this.manualRadOverride : 1.0;
      if (this.params.autoPulse) {
        this.callbacks.onUserInteractionStart?.();
      }
    }
  }

  private handlePointerUp(): void {
    if (!this.isPointerDown) return;
    this.isPointerDown = false;
    if (this.manualRadOverride === null && !this.isPadActive) {
      this.fieldTarget.rad = this.isHoveringCanvas ? 0.5 : 0.25;
    }
  }

  private handlePointerLeave(): void {
    this.isHoveringCanvas = false;
    if (!this.isPointerDown && !this.isPadActive && this.manualRadOverride === null) {
      this.fieldTarget.rad = 0.22;
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.params.interactionMode !== 'interact' || !this.isHoveringCanvas) return;
    // Scroll while hovering smoothly expands/contracts touchRadius
    if (e.ctrlKey || e.metaKey) return;
    const base = this.manualRadOverride ?? this.fieldTarget.rad;
    const next = clamp(base - e.deltaY * 0.0012, 0.0, 1.0);
    this.manualRadOverride = next;
    this.fieldTarget.rad = next;
    this.lastUserInteractionTime = this.simTime;
  }

  private handleResize(): void {
    if (this.isDisposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    const prevAspect = this.camera.aspect;
    const nextAspect = width / height;
    this.camera.aspect = nextAspect;
    this.camera.updateProjectionMatrix();

    // Gently re-frame when crossing between landscape and portrait orientations
    if ((prevAspect >= 1.0 && nextAspect < 1.0) || (prevAspect < 1.0 && nextAspect >= 1.0)) {
      this.resetCamera();
    }

    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, width >> 1), Math.max(1, height >> 1));
    }

    // Draw immediately after resize clears the WebGL drawing buffer so viewport never flashes black
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      // Mandatory software-WebGL pacing via GPU fenceSync poll + pause
      this.isTimeoutHandle = true;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.isDisposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.isTimeoutHandle = false;
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private cancelScheduledFrame(): void {
    if (this.isTimeoutHandle) {
      window.clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
  }

  private tick(): void {
    if (this.isDisposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFramePerf) * 0.001;
    this.lastFramePerf = now;
    const dt = clamp(rawDt, 0.001, 0.1);
    this.simTime = (now - this.startPerf) * 0.001;

    // Auto-pulse drift mode when active and user isn't dragging pad/canvas
    if (this.params.autoPulse && !this.isPointerDown && !this.isPadActive) {
      const pulse = computeAutoPulseState(this.simTime);
      this.fieldTarget.tx = pulse.tx;
      this.fieldTarget.ty = pulse.ty;
      this.fieldTarget.rad =
        this.manualRadOverride !== null ? this.manualRadOverride : pulse.rad;
    }

    // Exponential Gaussian-like damping toward target
    const s = this.params.smoothing;
    this.fieldCurrent.tx = dampValue(this.fieldCurrent.tx, this.fieldTarget.tx, s, dt);
    this.fieldCurrent.ty = dampValue(this.fieldCurrent.ty, this.fieldTarget.ty, s, dt);
    this.fieldCurrent.rad = dampValue(
      this.fieldCurrent.rad,
      this.fieldTarget.rad,
      Math.max(0.03, s * 1.15),
      dt
    );

    // Subtle alive breathing tilt on the floating sculpture slab
    this.sculptureGroup.rotation.y = Math.sin(this.simTime * 0.11) * 0.035;

    // Update GLSL uniforms
    this.uniforms.uTime.value = this.simTime;
    this.uniforms.uTouchX.value = this.fieldCurrent.tx;
    this.uniforms.uTouchY.value = this.fieldCurrent.ty;
    this.uniforms.uTouchRadius.value = this.fieldCurrent.rad;

    // Update atmospheric haze behind slab
    this.hazeMaterial.uniforms.uTime.value = this.simTime;
    this.hazeMaterial.uniforms.uTouchX.value = this.fieldCurrent.tx;
    this.hazeMaterial.uniforms.uTouchY.value = this.fieldCurrent.ty;
    this.hazeMaterial.uniforms.uTouchRadius.value = this.fieldCurrent.rad;

    this.controls.update();

    // Render frame
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // FPS measurement + throttled telemetry push (<= 10Hz)
    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.45) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (now - this.lastTelemetryPush >= 100) {
      this.lastTelemetryPush = now;
      this.callbacks.onTelemetry({
        tx: this.fieldCurrent.tx,
        ty: this.fieldCurrent.ty,
        rad: this.fieldCurrent.rad,
        fps: this.currentFps,
        isInteracting:
          this.isPointerDown ||
          this.isPadActive ||
          this.simTime - this.lastUserInteractionTime < 0.8,
      });
    }

    this.scheduleNextFrame();
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.cancelScheduledFrame();
    this.resizeObserver.disconnect();

    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.handlePointerMoveBound);
    el.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    el.removeEventListener('pointerleave', this.handlePointerLeaveBound);
    el.removeEventListener('wheel', this.handleWheelBound);
    el.removeEventListener('webglcontextlost', this.handleContextLostBound);
    el.removeEventListener('webglcontextrestored', this.handleContextRestoredBound);

    this.disposeLayerMeshes();
    this.hazeMaterial.dispose();
    this.disposedResources.forEach((r) => r.dispose());
    this.pmremEnv.dispose();
    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();

    if (el.parentElement === this.container) {
      this.container.removeChild(el);
    }
  }
}
