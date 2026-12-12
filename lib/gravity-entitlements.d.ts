export type GravityFreeFeature = 'glass'|'components'|'motion'|'idle'|'ripple'|'sdk'|'themes'|'studio';
export type GravityProFeature = 'fusion'|'depth'|'advancedLight'|'advancedMorph'|'audio'|'desktop'|'particles'|'fullStudio'|'customMaterials'|'advancedInspector';
export type GravityFeature = GravityFreeFeature | GravityProFeature;
export declare const GRAVITY_FEATURES: Readonly<Record<GravityFreeFeature,'free'> & Record<GravityProFeature,'pro'>>;
export interface GravityEntitlementsOptions {
  /** Local evaluation only. Never grants can() for a paid feature. */
  preview?:boolean;
  /** Trusted host key: ECDSA P-256, verify usage. Never import from the claim. */
  publicKey?:CryptoKey;
  audience?:string;
  subject?:string;
}
export interface GravityEntitlements {
  readonly tier:'free'|'preview'|'pro';
  can(id:GravityFeature):boolean;
  allowsPreview(id:GravityFeature):boolean;
  setPreview(enabled:boolean):void;
  verify(token:string):Promise<boolean>;
  clear():void;
}
export declare function createGravityEntitlements(options?:GravityEntitlementsOptions):GravityEntitlements;
