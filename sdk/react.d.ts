import type { RefCallback } from 'react';
import type { GravityOptions, GravitySession, GravitySurfaceOptions } from './index.js';
export type GravityReactOptions = Omit<GravityOptions, 'root' | 'signal'>;
/** Bind rootRef to one stage. React owns its lifetime; gravity is null until mounted. */
export declare function useGravity(options?: GravityReactOptions): {
  rootRef: RefCallback<HTMLElement>;
  gravity: GravitySession | null;
};
export declare function useGravitySurface(gravity: GravitySession | null, options?: GravitySurfaceOptions): RefCallback<HTMLElement>;
