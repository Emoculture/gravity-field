import type { MaterialEngine } from './engine.js';
import type { MaterialRenderer } from './material-renderer.js';
import type { MotionBinding } from './motion-controls.js';
export interface MotionOpticsOptions {
  root: HTMLElement;
  engine?: MaterialEngine;
  controls?: { control: HTMLElement; thumb: HTMLElement }[];
}
export interface MotionOpticsBinding extends MotionBinding {
  readonly renderer: MaterialRenderer;
}
export declare function bindMotionOptics(options: MotionOpticsOptions): MotionOpticsBinding;
