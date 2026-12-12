type Point = [number, number];
export declare class Spring {
  constructor(value?: number);
  value: number;
  target: number;
  velocity: number;
  snap(value: number): number;
  step(dtSeconds: number, elasticity?: number, viscosity?: number): number;
}
export interface PairOptions {
  a?: Point;
  b?: Point;
  pointer?: Point | null;
  attraction?: number;
  viscosity?: number;
  elasticity?: number;
  radius?: number;
  dragging?: 0 | 1 | null;
}
export declare class FieldPair {
  step(dtSeconds: number, options?: PairOptions): { a: Point; b: Point; bond: number };
}
export declare class WaveField {
  constructor(options?: { maxWaves?: number; lifetime?: number });
  emit(x: number, y: number, now: number, strength?: number): void;
  active(now: number): { x: number; y: number; born: number; strength: number }[];
}
