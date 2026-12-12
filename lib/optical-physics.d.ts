import type { MaterialId, RenderQuality } from './materials.js';
export interface OpticalLayer {
  /** Fraction of material thickness below the front face (0.005–1). */
  depth?: number;
  /** Relative interface refraction (0–2). */ refraction?: number;
  /** Chromatic separation (0–1). */ dispersion?: number;
  /** Internal reflection weight (0–1). */ reflectivity?: number;
  /** Layer blend weight (0–1). */ opacity?: number;
}
export interface OpticalDepth {
  /** Material thickness in CSS px (0–48). */ thickness?: number;
  /** Pointer-dependent shift factor (0–2). */ parallax?: number;
  layers?: readonly OpticalLayer[];
}
export interface OpticalLightSource {
  /** Point light position in stage CSS px. Both coordinates are required for a point. */
  x?: number;
  y?: number;
  /** Facing direction for a distant light, used when not a point. */
  direction?: readonly [number,number];
  /** Radiant strength (0–4). */ intensity?: number;
  /** Approximate blackbody temperature, kelvin (1000–12000). */ temperature?: number;
  /** Point light radius in CSS px (12–2400). */ radius?: number;
  /** Uses the current pointer while present, falls back to coordinates/direction. */
  followPointer?: boolean;
}
export interface OpticalLighting { sources?: readonly OpticalLightSource[]; }
export interface OpticalRipple {
  /** Strength multiplier (0–2). */ amplitude?: number;
  /** CSS pixels per second (30–640). */ speed?: number;
  /** Exponential decay per second (0–6). */ damping?: number;
}
export interface OpticalPhysics {
  /** Disabled unless configured. */ depth?: false | OpticalDepth;
  /** Disabled unless configured. */ light?: false | OpticalLighting;
  /** Omit for legacy waves, false to disable, or {} for material-specific defaults. */
  ripple?: false | OpticalRipple;
}
export interface RippleProfile extends Required<OpticalRipple> {
  wavelength: number;
  width: number;
}
export declare const OPTICAL_LIMITS: Readonly<{layers:3;lights:4}>;
export declare const RIPPLE_PROFILES: Readonly<Record<MaterialId,Readonly<RippleProfile>>>;
export declare function rippleProfile(materialId?: MaterialId, overrides?: false | OpticalRipple): Readonly<RippleProfile> | null;
export declare function lightTemperature(kelvin?: number): [number,number,number];
export declare function resolveOpticalDepth(depth?: false | OpticalDepth, quality?: RenderQuality, pointer?: {x:number;y:number} | null, width?: number, height?: number):
  {thickness:number;shift:readonly [number,number];layers:readonly Required<OpticalLayer>[]}|null;
export declare function resolveOpticalLights(light?: false | OpticalLighting, quality?: RenderQuality, pointer?: {x:number;y:number} | null):
  readonly {vec:readonly [number,number];radius:number;intensity:number;color:readonly [number,number,number]}[];
