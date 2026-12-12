type Point = [number, number];
export interface LegacyFrame {
  width: number;
  height: number;
  dpr?: number;
  a: Point;
  b?: Point;
  radius?: number;
  bond?: number;
  time?: number;
  pointer?: Point | null;
  wave?: [number, number, number] | null;
  sound?: number;
  refraction?: number;
  theme?: 'light' | 'dark';
  quality?: 'full' | 'eco';
  pressure?: Point;
  grow?: Point;
}
export declare class GravityRenderer {
  constructor(canvas: HTMLCanvasElement);
  readonly mode: 'webgl2' | 'canvas2d';
  draw(frame: LegacyFrame): boolean;
  destroy(): void;
}
