import type { RenderShape } from './material-renderer.js';
export interface GravityFusionOptions {
  /** Off by default. Only equal explicit nonnegative numeric groups connect. */
  enabled?: boolean;
  /** Normalized 0–1. Higher tension limits reach and restores more quickly. */
  tension?: number;
  /** Base reach from edge to edge, in CSS pixels. */
  reach?: number;
  /** Maximum number of decorative bridges, 0–16. */
  limit?: number;
}
export interface GravityFusionShape extends RenderShape { id: string }
export class GravityFusion {
  constructor(options?: GravityFusionOptions);
  /** True while an optical neck is growing or shrinking. */
  readonly active: boolean;
  /** Fresh contact onsets for the latest step, in CSS pixels. */
  readonly collisions: readonly { x: number; y: number; strength: number }[];
  configure(options?: GravityFusionOptions): this;
  reset(): void;
  step(shapes: readonly GravityFusionShape[], dtSeconds: number,
    options?: { capacity?: number; motion?: boolean; /** Monotonic seconds, so contact cooldowns expire across sleep. */ time?: number }): RenderShape[];
}
