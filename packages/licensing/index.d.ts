export type GravityLicenseKind = 'individual' | 'team';
export type GravitySigningPurpose = 'license' | 'revocation';
export interface GravityLicensePin {
  id: string;
  key: CryptoKey;
  purposes?: readonly GravitySigningPurpose[];
}
export interface GravityActivationRecord {
  v: 2;
  license: string | null;
  revocation: string | null;
  floor: number;
  clock: number;
}
/** Host owns encryption, authentication, atomicity and rollback resistance. */
export interface GravitySecureActivationStorage {
  read(): Promise<GravityActivationRecord | null>;
  write(record: GravityActivationRecord): Promise<void>;
}
export type GravityLicenseReason = 'active' | 'not-configured' | 'restore-required' | 'no-license'
  | 'clock-rollback' | 'license-not-yet-valid' | 'license-expired' | 'revocation-required'
  | 'revocation-not-yet-valid' | 'revocation-expired' | 'revoked' | 'invalid-revocation'
  | 'stale-revocation' | 'conflicting-revocation' | 'invalid-license' | 'storage-error' | 'invalid-storage';
export interface GravityLicenseStatus {
  active: boolean;
  reason: GravityLicenseReason;
  kind?: GravityLicenseKind;
  expiresAt?: number;
  revocationExpiresAt?: number;
}
export interface GravityActivationResult {
  accepted: boolean;
  reason: GravityLicenseReason;
  status: GravityLicenseStatus;
}
export interface GravityLicensing {
  status(): GravityLicenseStatus;
  restore(): Promise<GravityActivationResult>;
  activate(input: {license: string; revocation?: string}): Promise<GravityActivationResult>;
  applyRevocation(token: string): Promise<GravityActivationResult>;
  clear(): Promise<GravityActivationResult>;
}
export function createGravityLicensing(options?: {
  audience?: string;
  individualId?: string;
  teamId?: string;
  installationId?: string;
  keys?: readonly GravityLicensePin[];
  storage?: GravitySecureActivationStorage;
  now?: () => number;
  crypto?: Crypto;
}): GravityLicensing;
