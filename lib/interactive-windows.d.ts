import type { MaterialEngine } from './engine.js';
import type { MotionWorld, WorldOptions } from './interactive-physics.js';

export interface GravityWindowRect { x: number; y: number; width: number; height: number }
export type GravityWindowMode = 'normal' | 'maximized' | 'minimized' | 'closed';
export interface GravityWindowState { id: string; mode: GravityWindowMode; rect: GravityWindowRect }
export interface GravityWindowChange extends GravityWindowState {
  action: 'show' | 'close' | 'minimize' | 'maximize' | 'restore' | 'move' | 'resize' | 'reset';
}
export interface GravityWindowPhysics extends WorldOptions { quality?: 'full' | 'eco' | 'static'; }
export interface GravityWindowsOptions extends GravityWindowPhysics {
  engine?: MaterialEngine;
  world?: MotionWorld;
  onChange?: (change: GravityWindowChange) => void;
}
export interface GravityWindowManager {
  show(id:string):boolean;
  close(id:string):boolean;
  minimize(id:string):boolean;
  maximize(id:string):boolean;
  restore(id:string):boolean;
  reset():void;
  snapshot():GravityWindowState[];
  setOptions(patch:GravityWindowPhysics):void;
  impulse(id:string,x:number,y:number):boolean;
  destroy():void;
}
export declare function createGravityWindows(root:HTMLElement,options?:GravityWindowsOptions):GravityWindowManager;
