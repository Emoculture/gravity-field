# Gravity Field 0.7 — Security and verification

## Scope

**Local pilot only; not production-ready.** No server, npm registry or payment
service is open to the internet. This is a technical test implementation, not a
commercial release, legal review, penetration-test certificate, or claim of
compliance with OWASP/NIST. QuietMix source is untouched.

| Area | Technical control | Known limit |
| --- | --- | --- |
| Identity | Pseudonymous IDs; scrypt with individual salts and bounded work; server session tokens stored as digests; rotation and expiration; cookie HttpOnly/SameSite Strict | Loopback HTTP only; a deployment would require HTTPS + Secure cookies, independent auth review and recovery policy |
| Two factor | AES-GCM protection of TOTP secrets at rest, monotonic OTP counter, one-use hashed recovery codes, staff 2FA required | TOTP is not phishing-resistant. Both factors lost requires an operator process not provided |
| Authorization | Trusted session actor; role checks; object ownership and live team membership; access checked again at download | A local host administrator controls the process; no defense against hostile browser/process replacement |
| Abuse | Fixed time buckets, connection/body/session bounds and activation quotas, strictly scoped expiring one-use requests | Limits are in one process, not distributed; a public deployment needs production controls |
| Keys | Separate server-side P-256 keys for grants and revocations, distinct signing domains, rotation and retired-pin control | No HSM/KMS, formal key custody or independent enrollment channel |
| Offline | Signatures validated by legacy 0.6 verifier; license up to 30 days, complete revocation snapshot up to seven days, monotonically increasing serial | An offline copy learns revocation only from a new trusted snapshot or expiry. Installation ID is a logical identifier, not verified hardware |
| Registry | Verified npm archives, SHA-256 and Ed25519; one-use random 90-second tokens bound to user/package and artifact; server checks current access | Client verification is not anti-piracy; authentic delivery does not prevent redistribution |
| Data | Local locked atomic state, bounded event retention, no IP/email/phone fields or telemetry, no tokens in audit; encrypted recoverable backup | Single-process local filesystem only, logs are not tamper-proof; privacy operations and retention still need review |
| Recovery | Authenticated encrypted backup; no overwrite; quarantine blocks serving, credentials and tickets discarded, signing keys rotated on explicit recovery | Restore against an older snapshot alone cannot recover post-backup events. New pins and reissue needed; prior offline copies may survive their validity window |
| Payments | Test-only adapter, plans and events exist; orders/trials do not grant Pro and contain no payment data | No prices, payment provider, invoicing or binding terms |

Design references: [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
and [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html). The implementation
only exercises selected local controls. Do not equate these references with certification.

## Acceptance

- 0.6: [CI run](https://github.com/Emoculture/gravity-field/actions/runs/49029423841)
  successful; user confirmed Free and Pro on a phone. [PR #5](https://github.com/Emoculture/gravity-field/pull/5)
  merged to main as `691e503`.
- 0.7: 138 Node checks passed locally (115 inherited + 23 new); private web build passed. Service tests for user/role isolation, TOTP/recovery and token lifetimes;
  signature interoperability with the offline 0.6 client; local HTTP integration
  with scope rechecks; separate artifact staging, cryptographic verification and
  negative download cases; encrypted backup, quarantine and recovery.
- Loopback Chromium acceptance passed on desktop software WebGL2 and a 320 px reduced-motion static viewport. No external requests or browser page errors.
  Tests use synthetic accounts and loopback fixtures, not real purchases, production
  secrets or physical mobile devices.
- **NOT VERIFIED:** legal acceptance (license texts remain drafts), Gravity Desktop
  detection/rendering on physical Windows 11, public infrastructure, formal threat model
  approval, external privacy/security review, and production resilience under load.
