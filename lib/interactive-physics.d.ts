export interface WorldBounds {
  /** Top-left anchor, CSS pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface WorldShape {
  id: string;
  /** Undistorted target centre, CSS pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  rotation?: number;
  /** Relative mass (0.1–20), overrides the world's default. */
  mass?: number;
  /** Only matching groups interact. Numeric -1 is isolated. */
  group?: number | string;
  pinned?: boolean;
}
export interface WorldPose extends Required<WorldShape> {
  /** Screen-space velocity, CSS pixels per second. */
  vx: number;
  vy: number;
}
export interface WorldOptions {
  mass?: number;
  attraction?: number;
  repulsion?: number;
  elasticity?: number;
  viscosity?: number;
  inertia?: number;
  bounds?: WorldBounds | null;
  dragging?: string | null;
  reducedMotion?: boolean;
}
export declare class MotionWorld {
  constructor(options?: WorldOptions);
  readonly active: boolean;
  readonly settings: Readonly<Required<WorldOptions>>;
  sync(shapes: readonly WorldShape[]): void;
  set(options: WorldOptions): void;
  target(id: string, patch: Partial<Omit<WorldShape, 'id'>>): boolean;
  /** Impulse in nominal mass × px/s, before sharing with neighbours. */
  kick(id: string, vx: number, vy: number): boolean;
  /** Optional settings persist until changed, including the drag id. */
  step(dtSeconds: number, options?: WorldOptions): WorldPose[];
  snapshot(): WorldPose[];
  clear(): void;
}
export declare function createMotionWorld(options?: WorldOptions): MotionWorld;
