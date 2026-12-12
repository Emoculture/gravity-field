import type {MaterialEngine} from './engine.js';
export type GravityThemeId='polar'|'midnight'|'ember'|'aurora';
export interface GravityTheme {
  readonly name:string;
  readonly mode:'light'|'dark';
  /** Colors must be #RRGGBB. */
  readonly accent:string;
  readonly ink:string;
  readonly canvas:string;
  readonly tint:string;
  /** Unit interval. */
  readonly opacity:number;
  readonly refraction:number;
  /** CSS pixels, 0 to 128. */
  readonly radius:number;
}
export declare const GRAVITY_THEMES:Readonly<Record<GravityThemeId,GravityTheme>>;
export interface GravityThemesOptions {
  engine?:MaterialEngine;
  theme?:GravityThemeId|GravityTheme;
  durationMs?:number;
}
export interface GravityThemes {
  get(element?:HTMLElement):GravityTheme;
  apply(theme:GravityThemeId|GravityTheme,element?:HTMLElement):GravityTheme;
  clear(element?:HTMLElement):void;
  export(element?:HTMLElement):string;
  import(json:string,element?:HTMLElement):GravityTheme;
  destroy():void;
}
export declare function createGravityThemes(root:HTMLElement,options?:GravityThemesOptions):GravityThemes;
