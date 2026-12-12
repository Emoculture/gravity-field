export type Point = [number, number];
export interface Bounds { x: number; y: number; width: number; height: number }
export interface PhysicsOptions {
  attraction?: number;
  viscosity?: number;
  elasticity?: number;
}
export interface PhysicsShape extends Bounds {
  id: string;
  /** 0 = base response (default), 1 = denser, damped work material. */
  workActivity?: number;
  radius: number;
  rotation?: number;
  vertices?: Point[];
  group?: number | string;
}
export interface StepOptions extends PhysicsOptions {
  bounds?: Bounds;
  pointer?: Point | null;
  dragging?: string | null;
  pressed?: string | null;
}
export declare class MaterialPhysics {
  constructor(options?: PhysicsOptions & { bounds?: Bounds });
  readonly active: boolean;
  sync(shapes: PhysicsShape[]): void;
  step(dtSeconds: number, options?: StepOptions): PhysicsShape[];
  kick(id: string, vx: number, vy: number): void;
  clear(): void;
}
