import type { MotionQuality } from './motion.js';
export type ControlQuality = MotionQuality | 'balanced' | 'ultra';
export interface MotionBinding {
  refresh(): void;
  destroy(): void;
}
export interface TabOptions {
  quality?: ControlQuality;
  onChange?: (value: string, button: HTMLElement) => void;
}
export interface TabBinding extends MotionBinding {
  select(value: string, options?: { notify?: boolean }): boolean;
}
export interface ThumbBinding extends MotionBinding {
  readonly thumb: HTMLElement;
}
export interface MenuBinding extends MotionBinding {
  open(): void;
  close(options?: { hide?: boolean }): void;
}
export interface DialogBinding {
  open(source?: HTMLElement): void;
  close(returnValue?: string): void;
  destroy(): void;
}
export declare function magneticTabs(root: HTMLElement, options?: TabOptions): TabBinding;
export declare function elasticSlider(
  range: HTMLInputElement,
  options?: { onFrame?: (thumb: HTMLElement) => void }
): ThumbBinding;
export declare function fluidToggle(button: HTMLButtonElement): ThumbBinding;
export declare function growingMenu(trigger: HTMLElement, panel: HTMLElement): MenuBinding;
export declare function bloomDialog(dialog: HTMLDialogElement, trigger?: HTMLElement): DialogBinding;
export declare function animateLayout(root: HTMLElement, selector: string): MotionBinding;
export declare function setMotionQuality(root: HTMLElement, quality?: ControlQuality): void;
