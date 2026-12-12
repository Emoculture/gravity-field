export { Spring } from './physics.js';
export type Waveform = 'sine' | 'saw' | 'triangle' | 'pulse';
export type MotionQuality = 'auto' | 'full' | 'eco' | 'static';
export interface MotionSettings {
  waveform: Waveform;
  frequency: number;
  amplitude: number;
  viscosity: number;
  elasticity: number;
  quality: MotionQuality;
  axis: 'x' | 'y';
}
export interface MotionOptions extends Partial<MotionSettings> {
  autoplay?: boolean;
}
export interface MotionFrame {
  value: number;
  velocity: number;
  target: number;
  phase: number;
  time: number;
  dt: number;
  quality: Exclude<MotionQuality, 'auto'>;
}
export interface MotionController {
  readonly settings: Readonly<MotionSettings>;
  set(patch: Partial<MotionSettings>): void;
  start(): void;
  pause(): void;
  destroy(): void;
}
export declare const WAVES: Readonly<Record<Waveform, (cycle: number) => number>>;
export declare function sampleWave(shape: Waveform, cycle: number): number;
export declare function normalizeMotion(options?: MotionOptions): MotionSettings;
export declare function createMotion(
  target: HTMLElement | ((frame: MotionFrame) => void),
  options?: MotionOptions
): MotionController;
