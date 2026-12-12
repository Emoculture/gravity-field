import type { MaterialEngine, SurfaceOptions, Disposer } from './engine.js';
export type SurfaceBinding = (
  engine: MaterialEngine, element: HTMLElement, options?: SurfaceOptions
) => Disposer;
export declare const button: SurfaceBinding;
export declare const card: SurfaceBinding;
export declare const switchControl: SurfaceBinding;
export declare const slider: SurfaceBinding;
export declare const menu: SurfaceBinding;
export declare const navigation: SurfaceBinding;
export declare const modal: SurfaceBinding;
export declare const container: SurfaceBinding;
