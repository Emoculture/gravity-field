import type { MaterialEngine } from './engine.js';
export interface OverlayOptions {
  engine?: MaterialEngine;
}
export interface OverlayMenuOptions extends OverlayOptions {
  onSelect?: (value: string, button: HTMLButtonElement) => void;
}
export interface OverlayMenu {
  open(): void;
  close(): void;
  refresh(): void;
  destroy(): void;
}
export interface LiquidContextMenu extends OverlayMenu {
  /** Optional viewport coordinates in CSS pixels. */
  open(x?: number, y?: number): void;
}
export interface NotificationOptions extends OverlayOptions {
  /** Display time in milliseconds; zero keeps the notice until dismissed. */
  duration?: number;
  /** Maximum number of notices; 1–8, default 3. */
  limit?: number;
  /** Shared optical fusion group. Defaults to 7301. */
  group?: number;
}
export interface LiquidNotifications {
  push(message: string, options?: { title?: string; duration?: number }): () => void;
  clear(): void;
  destroy(): void;
}
export interface ElasticScrollbar {
  refresh(): void;
  destroy(): void;
}
export declare function createMorphingMenu(trigger: HTMLElement, panel: HTMLElement, options?: OverlayMenuOptions): OverlayMenu;
export declare function createLiquidContextMenu(target: HTMLElement, panel: HTMLElement, options?: OverlayMenuOptions): LiquidContextMenu;
export declare function createLiquidNotifications(root: HTMLElement, options?: NotificationOptions): LiquidNotifications;
export declare function createElasticScrollbar(scroller: HTMLElement, rail: HTMLElement, options?: OverlayOptions): ElasticScrollbar;
