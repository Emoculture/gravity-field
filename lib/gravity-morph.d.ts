/** A single implicitly closed stage-space ring, not an SVG path string. */
export type MorphPoint = readonly [number, number];
export interface MorphRect {
  /** Top-left position in stage units (default 0,0). */
  x?: number;
  y?: number;
  width: number;
  height: number;
  radius?: number;
}
export type MorphShape = MorphRect | readonly MorphPoint[];
export interface MorphFrame {
  points: [number,number][];
  /** Velocity per sampled point, in stage units per second. */
  velocity: [number,number][];
  /** SVG d attribute, suitable for an independent decorative layer. */
  path: string;
  bounds: {x:number;y:number;width:number;height:number};
  active: boolean;
}
export interface MorphSettings {
  /** Normalized 0..1. */ elasticity?: number;
  /** Normalized 0..1. */ viscosity?: number;
  reducedMotion?: boolean;
}
export interface MorphOptions extends MorphSettings {
  /** Particle budget chosen at construction, clamped to 8..256 (default 64). */
  samples?: number;
}
export interface MorphDriverOptions extends MorphOptions {
  /** Default true when RAF exists. False for deterministic stepping. */
  auto?: boolean;
  onFrame?: (frame:MorphFrame) => void;
  view?: Window;
}
export declare const MORPH_PAIRS: Readonly<Record<
  'buttonMenu' | 'cardWindow' | 'notificationPanel',
  readonly [Readonly<MorphRect>, Readonly<MorphRect>]
>>;
export declare function resampleClosed(shape:MorphShape, count?:number): [number,number][];
export declare function morphPath(points:readonly MorphPoint[]): string;
export declare class MorphBody {
  constructor(initial:MorphShape, options?:MorphOptions);
  readonly active: boolean;
  readonly samples: number;
  readonly elasticity: number;
  readonly viscosity: number;
  readonly reducedMotion: boolean;
  set(options?:MorphSettings): this;
  snap(shape:MorphShape): this;
  to(shape:MorphShape): this;
  /** Seconds, capped at 0.1 per call. */
  step(dtSeconds:number): MorphFrame;
  snapshot(): MorphFrame;
}
export interface MorphController {
  readonly active: boolean;
  set(options?:MorphSettings & {auto?:boolean}): this;
  to(shape:MorphShape): this;
  snap(shape:MorphShape): this;
  step(dtSeconds:number): MorphFrame;
  snapshot(): MorphFrame;
  destroy(): void;
}
export declare function createMorph(
  target: SVGPathElement | ((frame:MorphFrame)=>void),
  initial: MorphShape,
  options?: MorphDriverOptions
): MorphController;
