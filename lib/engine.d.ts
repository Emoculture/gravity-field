import type {ParticleOptions} from './gravity-particles.js';
import type { OpticalPhysics } from './optical-physics.js';
import type { GravityFusionOptions } from './gravity-fusion.js';
import type { Material, Optics, MaterialId, Quality, RenderQuality, Theme } from './materials.js';
import type { PhysicsOptions, Point } from './material-physics.js';
import type { RendererMode, RendererStats, SurfaceTheme } from './material-renderer.js';
export type { MaterialId, Quality, RenderQuality, Theme, PhysicsOptions, RendererMode };
export type Disposer = () => void;
export interface SurfaceOptions {
  id?: string;
  group?: number;
  radius?: number;
  shape?: 'rect' | 'circle' | 'capsule' | 'polygon';
  rotation?: number;
  vertices?: Point[] | undefined;
  draggable?: boolean;
  /** Keep move() offsets exact; useful when another oscillator owns position. */
  direct?: boolean;
  onDetach?: () => void;
}
export interface EngineStats {
  fps: number;
  /** Wall-clock rates for active work, not physical display presents. */
  engineHz?:number;
  renderHz?:number;
  drawsHz?:number;
  spanMs?:number;
  /** Elapsed time since previous active submission; 0 when waking. */
  frameMs?: number;
  /** Rolling 95th percentile of up to 60 active intervals, in milliseconds. */
  p95Ms?: number;
  /** CPU-side wall time inside the engine, including submission, not GPU time. */
  cpuMs?: number;
  /** Auto's current linear scale relative to the balanced budget (manual: 1). */
  resolutionScale?: number;
  mode: RendererMode;
  renderer: RendererMode;
  rendererStats: RendererStats | null;
  requestedQuality: Quality;
  visible: number;
  omitted?: number;
  frames: number;
  active: boolean;
  quality: RenderQuality;
}
export interface EngineOptions {
  root: HTMLElement;
  canvas?: HTMLCanvasElement;
  backdrop?: CanvasImageSource | null;
  material?: MaterialId;
  quality?: Quality;
  theme?: Theme;
  physics?: PhysicsOptions & { mass?: number };
  opticalPhysics?: OpticalPhysics;
  fusion?: false | GravityFusionOptions;
  particles?: false | ParticleOptions;
  onStats?: (stats: EngineStats) => void;
}
export declare class MaterialEngine {
  constructor(options: EngineOptions);
  readonly stats: EngineStats;
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly material: MaterialId;
  readonly theme: Theme;
  readonly requestedQuality: Quality;
  readonly current: Material;
  subscribe(listener:(stats:EngineStats)=>void, options?:{everyFrame?:boolean}):Disposer;
  attach(element: HTMLElement, options?: SurfaceOptions): Disposer;
  setMaterial(id: MaterialId): void;
  setQuality(id: Quality): void;
  setTheme(id: Theme): void;
  setPhysics(options: PhysicsOptions & { mass?: number }): void;
  setOpticalPhysics(options: OpticalPhysics): void;
  setParticles(options?:false | ParticleOptions):void;
  setFusion(options: false | GravityFusionOptions): void;
  setAudioFeatures(features: {amplitude:number;peak?:number;bass?:number;mid?:number;treble?:number} | null,
    options?: {sensitivity?:number}): void;
  setOptics(options: Partial<Optics>): void;
  move(id: string, offset: Point): void;
  update(id: string, options: Omit<SurfaceOptions, "id" | "onDetach">): boolean;
  pulse(x: number, y: number, strength?: number): void;
  setAudioLevel(level: number): void;
  /** 0 restores the current preset, 1 applies denser work optics and damping.
   * Returns false for a missing/detached surface or non-finite value. */
  setSurfaceTheme(elementOrId: string | HTMLElement, options: SurfaceTheme | null): boolean;
  setSurfaceActivity(elementOrId: string | HTMLElement, amount: number): boolean;
  setBackdrop(source?: CanvasImageSource | null, revision?: number): void;
  /** For isolated layout changes, remeasure only this subtree. Omit for reflow. */
  invalidate(subtree?: Element): void;
  reset(): void;
  destroy(): void;
}
