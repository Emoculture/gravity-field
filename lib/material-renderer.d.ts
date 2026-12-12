import type { MaterialId, Optics, RenderQuality, Theme } from './materials.js';
import type { Bounds, Point } from './material-physics.js';
import type { OpticalPhysics } from './optical-physics.js';
export type RendererMode = 'webgl2' | 'canvas2d' | 'static';
export interface RenderShape extends Bounds {
  radius: number;
  /** 0 = unmodified preset (default), 1 = dense work optics. */
  workActivity?: number;
  rotation?: number;
  group?: number;
  vertices?: Point[];
}
export interface Frame {
  width: number;
  height: number;
  dpr?: number;
  quality: RenderQuality;
  theme: Theme;
  shapes: RenderShape[];
  backdrop?: CanvasImageSource | null;
  backdropRevision?: number;
  material: Optics;
  materialId?: MaterialId;
  opticalPhysics?: OpticalPhysics;
  pointer?: { x: number; y: number } | null;
  waves?: { x: number; y: number; age: number; strength: number }[];
  time: number;
}
export interface RendererOptions {
  onError?: (error: Error) => void;
  onInvalidate?: () => void;
}
export interface RendererStats {
  programs: number;
  textures: number;
  buffers: number;
  frames: number;
  uploads: number;
  shapes: number;
  waves: number;
  omitted: number;
  pixels: number;
  /** Latest GL frame: non-overlapping draws, scissored pixels and primary
   * SDF candidates. Excludes the conditional secondary shadow lookup. */
  drawCalls: number;
  shadedPixels: number;
  fieldTests: number;
  /** Cumulative polygon texture updates; independent of backdrop uploads. */
  geometryUploads: number;
  /** Last completed, non-disjoint elapsed-query result (GL draws only).
   * Null if unavailable. No timer polling while the field is asleep. */
  gpuMs: number | null;
  gpuTimer: boolean;
  gpuSamples: number;
}
export declare class MaterialRenderer {
  constructor(canvas: HTMLCanvasElement, options?: RendererOptions);
  readonly stats: RendererStats;
  readonly mode: RendererMode;
  render(frame: Frame): boolean;
  destroy(): void;
}
