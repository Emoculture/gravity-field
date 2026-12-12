import type {RenderQuality} from './materials.js';
export interface ParticleOptions { enabled?:boolean; density?:number; size?:number; speed?:number; glow?:number; adaptive?:boolean }
export interface ParticleShape { id:string|number; x:number; y:number; width:number; height:number; rotation?:number; fxParticleIgnore?:boolean }
export interface ParticleSprite { shapeId:string|number; x:number; y:number; size:number; alpha:number; glow:number }
export interface ParticleInput { shapes?:readonly ParticleShape[]; quality?:RenderQuality; audio?:{amplitude?:number;peak?:number;bass?:number}|null }
export declare const PARTICLE_LIMIT:48;
export declare function particleBudget(quality:RenderQuality,density?:number,adaptive?:boolean):number;
export declare class ParticleField {
  constructor(options?:false|ParticleOptions);
  readonly awake:boolean;
  configure(options:false|ParticleOptions):void;
  clear():void;
  burst(x:number,y:number,strength?:number):boolean;
  /** Advances by seconds. Returned reusable view is valid until the next step. */
  step(dt:number, input?:ParticleInput):readonly ParticleSprite[];
}
