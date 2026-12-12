import type { MaterialEngine } from './engine.js';
export interface GravityIdleSettings {
  idleMs: number;
  intensity: number;
  durationMs: number;
  reducedMotion: boolean;
}
export interface GravityIdleSnapshot {
  id: string;
  state: 'idle' | 'active';
  activity: number;
  lastAt: number | null;
}
export interface GravityIdleBinding {
  activate(target: string | HTMLElement): boolean;
  refresh(): void;
  settings(): GravityIdleSettings;
  set(options?: Partial<GravityIdleSettings>): void;
  reset(): void;
  snapshot(): GravityIdleSnapshot[];
  destroy(): void;
}
export declare function createGravityIdle(root: HTMLElement,
  options?: Partial<GravityIdleSettings> & { engine?: Pick<MaterialEngine, 'setSurfaceActivity'> }
): GravityIdleBinding;
