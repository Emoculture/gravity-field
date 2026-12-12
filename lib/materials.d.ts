export type MaterialId = 'glass' | 'ferrofluid' | 'elastic-gel';
export type Theme = 'dark' | 'light';
export type RenderQuality = 'ultra' | 'balanced' | 'eco' | 'static';
export type Quality = RenderQuality | 'auto';
export interface Optics {
  refraction: number;
  dispersion: number;
  roughness: number;
  metallic: number;
  merge: number;
  tint: readonly [number, number, number];
  opacity: number;
}
export interface Material extends Optics {
  label: string;
  attraction: number;
  viscosity: number;
  elasticity: number;
}
export interface QualityBudget {
  dpr: number;
  /** 0 = uncapped on active frames. Static renders only on invalidation. */
  fps: number;
  maxShapes: number;
}
export declare const MATERIALS: Readonly<Record<MaterialId, Readonly<Material>>>;
export declare const QUALITIES: Readonly<Record<RenderQuality, Readonly<QualityBudget>>>;
export declare function materialAt(id?: MaterialId, overrides?: Partial<Omit<Material, 'label'>>): Material;
export declare function blendMaterial(from: Material, to: Material, progress: number): Material;
