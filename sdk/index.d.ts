import type { Disposer, EngineOptions, EngineStats, MaterialEngine, SurfaceOptions } from '../lib/engine.js';
import type { Optics } from '../lib/materials.js';

export interface GravityOptions extends EngineOptions {
  optics?: Partial<Optics>;
  /** Abort destroys the whole session. A pre-aborted signal rejects construction. */
  signal?: AbortSignal;
}
export type GravityPatch = Omit<GravityOptions, 'root' | 'signal' | 'canvas' | 'onStats'>;
export type GravitySurfaceKind = keyof typeof import('../lib/components.js');
export interface GravitySurfaceOptions extends SurfaceOptions { kind?: GravitySurfaceKind }
export type GravitySurfacePatch = Omit<SurfaceOptions, 'id' | 'onDetach'>;
export interface GravitySurface {
  readonly id: string;
  readonly active: boolean;
  /** False for detached handles (including after reuse of the same ID). */
  update(patch: GravitySurfacePatch): boolean;
  /** Absolute offset relative to the DOM anchor, in CSS px. */
  move(x: number, y: number): boolean;
  detach(): void;
}
export interface GravitySession {
  readonly engine: MaterialEngine;
  readonly stats: EngineStats;
  readonly destroyed: boolean;
  attach(element: HTMLElement, options?: GravitySurfaceOptions): GravitySurface;
  configure(patch: GravityPatch): void;
  /** Register a synchronous disposer. Its return value allows early release. */
  own(cleanup: Disposer): Disposer;
  destroy(): void;
}
export declare function createGravity(options: GravityOptions): GravitySession;
