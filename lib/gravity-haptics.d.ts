import type { MaterialEngine } from './engine.js';
export type HapticKind = 'button'|'switch'|'slider'|'collision';
export interface HapticOptions {
  enabled?: boolean;
  strength?: number;
  navigator?: Pick<Navigator,'vibrate'|'userActivation'>;
  motion?: MediaQueryList;
  clock?: ()=>number;
  /** Optional explicit host bridge; browser vibration is the default fallback. */
  feel?: (pattern: number[], meta: {kind:HapticKind|'stop';energy:number})=>void|boolean|Promise<void|boolean>;
}
export class GravityHaptics {
  constructor(options?:HapticOptions);
  readonly enabled:boolean;
  readonly supported:boolean;
  readonly strength:number;
  configure(options?:Pick<HapticOptions,'enabled'|'strength'>):this;
  pulse(kind?:HapticKind,energy?:number):boolean;
  stop():void;
  destroy():void;
}
export function bindGravityHaptics(root:HTMLElement,options?:{
  engine?:MaterialEngine;
  haptics?:GravityHaptics;
  collisions?:boolean;
}):{haptics:GravityHaptics;destroy():void};
