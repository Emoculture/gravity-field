import type {MaterialEngine} from './engine.js';
import type {MotionWorld, WorldOptions} from './interactive-physics.js';

export interface VisualOptions {engine?: MaterialEngine}
export interface VisualBinding {refresh(): void; destroy(): void}
export interface MagneticDockOptions extends VisualOptions {
  onSelect?: (value: string, button: HTMLButtonElement) => void;
}
export interface MagneticDockBinding extends VisualBinding {
  select(value: string): boolean;
}
export interface LiquidSwitchOptions extends VisualOptions {
  onChange?: (checked: boolean, button: HTMLButtonElement) => void;
}
export interface LiquidSwitchBinding extends VisualBinding {
  readonly checked: boolean;
  readonly thumb: HTMLElement;
  set(value: boolean): void;
}
export interface GravityCardsOptions extends VisualOptions, WorldOptions {
  /** Dedicated to this deck: reset and destroy own its body collection. */
  world?: MotionWorld;
}
export interface GravityCardsBinding extends VisualBinding {
  readonly world: MotionWorld;
  set(options: WorldOptions): void;
  reset(): void;
}
export interface GravityTooltipBinding extends VisualBinding {
  readonly element: HTMLElement;
  show(trigger: HTMLElement): void;
  hide(): void;
}
export declare function createMagneticDock(root: HTMLElement, options?: MagneticDockOptions): MagneticDockBinding;
export declare function createLiquidSwitch(button: HTMLButtonElement, options?: LiquidSwitchOptions): LiquidSwitchBinding;
export declare function createGravityCards(root: HTMLElement, options?: GravityCardsOptions): GravityCardsBinding;
export declare function createGravityTooltip(root: HTMLElement, options?: VisualOptions): GravityTooltipBinding;
